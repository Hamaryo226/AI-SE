package aise.lab.modern;

import jakarta.servlet.http.HttpServletRequest;
import java.util.Set;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.server.ResponseStatusException;

@RestController
public final class ContractController {
    public record Contract(String memberId, String contract, long feeYen) {}
    private final JdbcTemplate jdbc;
    public ContractController(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    @GetMapping(value = "/api/members/{memberId}/contract", produces = "application/json")
    public Contract findContract(@PathVariable("memberId") String id, HttpServletRequest request) {
        var s = request.getSession(false);
        if (s == null || !(s.getAttribute("role") instanceof String role) ||
            !Set.of("reader","clerk","approver").contains(role) ||
            !(s.getAttribute("tenant") instanceof String tenant) ||
            !(s.getAttribute("branch") instanceof String branch))
            throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        if (!id.matches("[0-9]{12}")) throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        return jdbc.query(
            "select contract,fee_yen from aise_lab.member_v2 where tenant=? and branch=? and member_id=?",
            (rs, i) -> new Contract(id, rs.getString(1), rs.getLong(2)),
            tenant, branch, id).stream().findFirst()
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
    }
}
