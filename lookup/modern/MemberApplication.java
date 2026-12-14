package aise.lab.modern;

import com.fasterxml.jackson.core.StreamReadFeature;
import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.json.JsonMapper;
import jakarta.servlet.http.HttpServletRequest;
import java.io.IOException;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Set;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.dao.DataAccessException;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RestController;

@SpringBootApplication
public class MemberApplication {
    public static void main(String[] args) {
        SpringApplication.run(MemberApplication.class, args);
    }
}

@RestController
class Members {
    public record Row(String id, long fee, boolean renew) {}
    private record Match(String id, Long fee, boolean uniqueMapping) {}
    private final JdbcTemplate jdbc;
    Members(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    private static final JsonMapper JSON = JsonMapper.builder()
        .enable(StreamReadFeature.STRICT_DUPLICATE_DETECTION)
        .enable(DeserializationFeature.FAIL_ON_TRAILING_TOKENS)
        .build();

    // Preserve an authorized v1 hit even if the mapping or target is broken.
    // A second row suffices to reject an ambiguous forward mapping.
    private static final String LEGACY = """
        SELECT n.member_id, n.fee_yen,
               (SELECT count(*) = 1 FROM aise_lab.member_mapping r
                WHERE r.tenant = m.tenant AND r.member_id = m.member_id) AS unique_mapping
        FROM aise_lab.member_v1 o
        LEFT JOIN aise_lab.member_mapping m
          ON m.tenant = o.tenant AND m.legacy_id = o.member_id
        LEFT JOIN aise_lab.member_v2 n
          ON n.tenant = m.tenant AND n.member_id = m.member_id
         AND n.branch = o.branch AND n.contract = o.contract
        WHERE o.tenant = ? AND o.branch = ? AND o.member_id = ?
        LIMIT 2
        """;

    private static final String CURRENT = """
        SELECT member_id, fee_yen, true AS unique_mapping
        FROM aise_lab.member_v2
        WHERE tenant = ? AND branch = ? AND member_id = ?
        LIMIT 2
        """;

    @PostMapping("/api/members/lookup")
    public ResponseEntity<Row> lookup(HttpServletRequest request) {
        var session = request.getSession(false);
        if (session == null ||
            !(session.getAttribute("tenant") instanceof String tenant) || !tenant.matches("[A-Z]") ||
            !(session.getAttribute("branch") instanceof String branch) || !branch.matches("[0-9]{2}") ||
            !(session.getAttribute("role") instanceof String role) ||
            !Set.of("reader", "clerk", "approver").contains(role)) {
            return empty(HttpStatus.FORBIDDEN);
        }
        if (request.getQueryString() != null) return empty(HttpStatus.BAD_REQUEST);
        if (!isJson(request.getContentType())) return empty(HttpStatus.UNSUPPORTED_MEDIA_TYPE);

        JsonNode body;
        try (var input = new InputStreamReader(request.getInputStream(), StandardCharsets.UTF_8.newDecoder())) {
            body = JSON.readTree(input);
        } catch (IOException e) {
            return empty(HttpStatus.BAD_REQUEST);
        }
        if (body == null || !body.isObject() || body.size() != 2 ||
            !body.path("mode").isTextual() || !body.path("number").isTextual()) {
            return empty(HttpStatus.BAD_REQUEST);
        }
        String mode = body.get("mode").textValue();
        String number = body.get("number").textValue();
        String sql;
        if ("legacy".equals(mode) && number.matches("[0-9]{8}")) {
            sql = LEGACY;
        } else if ("current".equals(mode) && number.matches("[0-9]{12}")) {
            sql = CURRENT;
        } else {
            return empty(HttpStatus.BAD_REQUEST);
        }

        List<Match> matches;
        try {
            matches = jdbc.query(sql, (rs, i) -> new Match(
                rs.getString("member_id"), rs.getObject("fee_yen", Long.class), rs.getBoolean("unique_mapping")),
                tenant, branch, number);
        } catch (DataAccessException e) {
            return empty(HttpStatus.SERVICE_UNAVAILABLE);
        }
        if (matches.isEmpty()) return empty(HttpStatus.NOT_FOUND);
        if (matches.size() != 1) return empty(HttpStatus.CONFLICT);
        Match row = matches.get(0);
        if (!row.uniqueMapping() || row.id() == null || !row.id().matches("[0-9]{12}") ||
            row.fee() == null || row.fee() < 0 || row.fee() > 9_999_999_999L) {
            return empty(HttpStatus.CONFLICT);
        }
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).contentType(MediaType.APPLICATION_JSON)
            .header("X-Member-Lookup", "1")
            .body(new Row(row.id(), row.fee(), "clerk".equals(role)));
    }

    private static boolean isJson(String contentType) {
        if (contentType == null) return false;
        try {
            MediaType type = MediaType.parseMediaType(contentType);
            return MediaType.APPLICATION_JSON.equalsTypeAndSubtype(type)
                && (type.getCharset() == null || StandardCharsets.UTF_8.equals(type.getCharset()));
        } catch (IllegalArgumentException e) {
            return false;
        }
    }

    private static ResponseEntity<Row> empty(HttpStatus status) {
        return ResponseEntity.status(status).cacheControl(CacheControl.noStore())
            .header("X-Member-Lookup", "1").build();
    }
}
