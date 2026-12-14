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

// Isolated synthetic rehearsal. No transport or acknowledgement.
@Configuration
public class PartnerBatch {
    private static final String LOCK = """
        LOCK TABLE aise_lab.cutover, aise_lab.member_v1, aise_lab.member_v2,
                   aise_lab.member_mapping, aise_lab.partner_expected, aise_lab.partner_run, aise_lab.partner_outbox
        IN SHARE ROW EXCLUSIVE MODE
        """;
    private static final String CHECK_SOURCE = """
        SELECT count(*) FROM aise_lab.partner_checked_schedule WHERE business_day=? AND generation=?
        """;
    private static final String OPEN_DAY = """
        INSERT INTO aise_lab.partner_run (business_day, generation, expected_count)
        SELECT business_day, generation, expected_count FROM aise_lab.partner_checked_schedule
        WHERE business_day=? AND generation=?
        ON CONFLICT (business_day) DO NOTHING
        """;
    private static final String PREPARE = """
        INSERT INTO aise_lab.partner_outbox
            (business_day, tenant, member_id, branch, contract, fee_yen, legacy_fee_yen, state, payload)
        SELECT ?, tenant, member_id, branch, contract, fee_yen, legacy_fee_yen, state, payload
        FROM aise_lab.partner_source
        """;
    private static final String CHECK_DAY = """
        SELECT count(*) FROM aise_lab.partner_matched_days WHERE business_day=? AND generation=?
        """;

    @Bean
    public Step partnerStep(JobRepository repository, PlatformTransactionManager transaction, JdbcTemplate jdbc) {
        return new StepBuilder("partnerStep", repository).tasklet((contribution, context) -> {
            Object parameter = context.getStepContext().getJobParameters().get("businessDay");
            if (!(parameter instanceof String day) || !day.matches("[1-9][0-9]{3}-[0-9]{2}-[0-9]{2}")) {
                throw new IllegalArgumentException("businessDay is required in yyyy-MM-dd format");
            }
            LocalDate businessDay = LocalDate.parse(day);
            Object requested = context.getStepContext().getJobParameters().get("generation");
            if (!(requested instanceof Long generation) || generation < 1L) {
                throw new IllegalArgumentException("A positive generation (Long) is required");
            }
            jdbc.execute(LOCK);
            if (jdbc.queryForObject(CHECK_SOURCE, Long.class, businessDay, generation) != 1L) {
                throw new IllegalStateException("Daily source unavailable or inconsistent");
            }
            int newRun = jdbc.update(OPEN_DAY, businessDay, generation);
            if (newRun == 1) jdbc.update(PREPARE, businessDay);
            if (jdbc.queryForObject(CHECK_DAY, Long.class, businessDay, generation) != 1L) {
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
