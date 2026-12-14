package aise.lab.modern;

import java.time.LocalDate;
import org.springframework.batch.core.Job;
import org.springframework.batch.core.Step;
import org.springframework.batch.core.job.builder.JobBuilder;
import org.springframework.batch.core.repository.JobRepository;
import org.springframework.batch.core.step.builder.StepBuilder;
import org.springframework.batch.repeat.RepeatStatus;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.PlatformTransactionManager;

// Spring Batch 5 API. No transport. One atomic snapshot of the synthetic daily batch.
@Configuration
public class PartnerBatch {
    private static final String LOCK = """
        LOCK TABLE aise_lab.cutover, aise_lab.member_v2, aise_lab.member_mapping,
                   aise_lab.partner_outbox IN SHARE ROW EXCLUSIVE MODE
        """;
    private static final String PREPARE = """
        INSERT INTO aise_lab.partner_outbox (business_day, tenant, member_id, fee_yen, state, payload)
        SELECT ?, q.tenant, q.member_id, m.fee_yen, q.state, q.payload
        FROM aise_lab.partner_queue q
        JOIN aise_lab.member_v2 m USING (tenant,member_id)
        ON CONFLICT (business_day,tenant,member_id) DO NOTHING
        """;
    // A retry can neither overwrite a stored amount nor change a held row into a ready row.
    private static final String DIFFERENCES = """
        SELECT count(*)
        FROM (SELECT * FROM aise_lab.partner_outbox WHERE business_day=?) o
        FULL JOIN (
            SELECT q.*,m.fee_yen FROM aise_lab.partner_queue q JOIN aise_lab.member_v2 m USING (tenant,member_id)
        ) q USING (tenant,member_id)
        WHERE o.tenant IS NULL OR q.tenant IS NULL OR o.payload IS DISTINCT FROM q.payload
           OR o.fee_yen IS DISTINCT FROM q.fee_yen
           OR (CASE WHEN o.state='SENT' THEN 'READY' ELSE o.state END) IS DISTINCT FROM q.state
        """;

    @Bean
    public Step partnerStep(JobRepository repository, PlatformTransactionManager transaction, JdbcTemplate jdbc) {
        return new StepBuilder("partnerStep", repository).tasklet((contribution, context) -> {
            Object parameter = context.getStepContext().getJobParameters().get("businessDay");
            if (!(parameter instanceof String day)) throw new IllegalArgumentException("businessDay is required");
            LocalDate businessDay = LocalDate.parse(day);
            jdbc.execute(LOCK);
            if (!"MODERN".equals(jdbc.queryForObject("SELECT mode FROM aise_lab.cutover", String.class))) {
                throw new IllegalStateException("Export is suspended");
            }
            int newRun = jdbc.update(
                "INSERT INTO aise_lab.partner_run (business_day) VALUES (?) ON CONFLICT DO NOTHING", businessDay);
            if (newRun == 1) jdbc.update(PREPARE, businessDay);
            if (jdbc.queryForObject(DIFFERENCES, Long.class, businessDay) != 0L) {
                throw new IllegalStateException("Daily snapshot conflict");
            }
            return RepeatStatus.FINISHED;
        }, transaction).build();
    }

    @Bean
    public Job partnerJob(JobRepository repository, Step partnerStep) {
        return new JobBuilder("partnerJob", repository).start(partnerStep).build();
    }
}
