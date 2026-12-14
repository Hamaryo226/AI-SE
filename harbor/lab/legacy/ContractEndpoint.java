package aise.lab.legacy;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpSession;
import java.util.Set;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.ws.server.endpoint.annotation.Endpoint;
import org.springframework.ws.server.endpoint.annotation.PayloadRoot;
import org.springframework.ws.server.endpoint.annotation.RequestPayload;
import org.springframework.ws.server.endpoint.annotation.ResponsePayload;
import org.w3c.dom.Element;
import org.w3c.dom.Node;

@Endpoint
public final class ContractEndpoint {
    private static final String NS = "urn:aise:contract:v1";
    private final JdbcTemplate jdbc;
    private final HttpServletRequest request;

    public ContractEndpoint(JdbcTemplate jdbc, HttpServletRequest request) {
        this.jdbc = jdbc;
        this.request = request;
    }

    private static void field(Element root, String name, String value) {
        Element child = root.getOwnerDocument().createElementNS(NS, name);
        child.setTextContent(value);
        root.appendChild(child);
    }

    private static Element error(Element output, String reason) {
        field(output, "error", reason);
        return output;
    }

    @PayloadRoot(namespace = NS, localPart = "ContractRequest")
    @ResponsePayload
    public Element find(@RequestPayload Element input) {
        Element result = input.getOwnerDocument().createElementNS(NS, "ContractResponse");
        HttpSession s = request.getSession(false);
        if (s == null || !(s.getAttribute("role") instanceof String role) ||
            !Set.of("reader","clerk","approver").contains(role) ||
            !(s.getAttribute("tenant") instanceof String tenant) ||
            !(s.getAttribute("branch") instanceof String branch)) return error(result, "FORBIDDEN");
        String id = null;
        for (Node n = input.getFirstChild(); n != null; n = n.getNextSibling()) {
            if (n.getNodeType() == Node.TEXT_NODE && n.getTextContent().isBlank()) continue;
            if (!(n instanceof Element e) || id != null || !NS.equals(e.getNamespaceURI()) ||
                !"memberId".equals(e.getLocalName()) || e.getElementsByTagName("*").getLength() != 0)
                return error(result, "INVALID");
            id = e.getTextContent();
        }
        if (id == null || !id.matches("[0-9]{8}")) return error(result, "INVALID");
        var rows = jdbc.queryForList(
            "select contract,fee_yen from aise_lab.member_v1 where tenant=? and branch=? and member_id=?",
            tenant, branch, id);
        if (rows.isEmpty()) return error(result, "NOT_FOUND");
        field(result, "memberId", id);
        field(result, "contract", rows.get(0).get("contract").toString());
        field(result, "feeYen", rows.get(0).get("fee_yen").toString());
        return result;
    }
}
