package aise.lab.legacy;

import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Controller;
import org.springframework.ui.Model;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.SessionAttribute;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.http.HttpStatus;

// The authentication layer must populate these session attributes on the server.
@Controller
public final class LegacyMembers {
    private final JdbcTemplate jdbc;
    public LegacyMembers(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    @GetMapping("/members")
    public String members(@SessionAttribute("tenant") String tenant,
                          @SessionAttribute("branch") String branch,
                          @SessionAttribute("role") String role, Model model) {
        if (!Set.of("reader", "clerk", "approver").contains(role)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        }
        List<Map<String, Object>> rows = jdbc.queryForList(
            "select member_id, fee_yen from aise_lab.member_v1 where tenant=? and branch=? order by member_id",
            tenant, branch);
        model.addAttribute("members", rows);
        model.addAttribute("canRenew", "clerk".equals(role));
        return "members";
    }
}
