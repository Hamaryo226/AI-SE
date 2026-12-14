package aise.lab.modern;

import java.util.List;
import java.util.Set;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.bind.annotation.SessionAttribute;
import org.springframework.web.server.ResponseStatusException;

@SpringBootApplication
public class MemberApplication {
    public static void main(String[] args) {
        SpringApplication.run(MemberApplication.class, args);
    }
}

// No tenant, branch or role may be supplied by the request parameters.
@RestController
class Members {
    public record Row(String id, long fee, boolean renew) {}
    private final JdbcTemplate jdbc;
    Members(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    @GetMapping("/api/members")
    public List<Row> list(@SessionAttribute("tenant") String tenant,
                          @SessionAttribute("branch") String branch,
                          @SessionAttribute("role") String role) {
        if (!Set.of("reader", "clerk", "approver").contains(role)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        }
        return jdbc.query(
            "select member_id, fee_yen from aise_lab.member_v2 where tenant=? and branch=? order by member_id",
            (r, i) -> new Row(r.getString(1), r.getLong(2), "clerk".equals(role)),
            tenant, branch);
    }
}
