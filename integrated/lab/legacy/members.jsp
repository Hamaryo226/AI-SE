<%@ page contentType="text/html; charset=UTF-8" %>
<%@ taglib uri="http://java.sun.com/jsp/jstl/core" prefix="c" %>
<!doctype html>
<html lang="ja">
<head><meta charset="utf-8"><title>会員照会</title></head>
<body>
<h1>会員照会</h1>
<label for="member">会員番号（8桁）</label>
<input id="member" type="text" inputmode="numeric" maxlength="8" pattern="[0-9]{8}">
<table>
  <thead><tr><th>会員番号</th><th>月額（円）</th><th>更新申請</th></tr></thead>
  <tbody>
    <c:forEach var="row" items="${members}">
    <tr><td><c:out value="${row.member_id}"/></td><td><c:out value="${row.fee_yen}"/></td>
    <td>${canRenew ? '可' : '不可'}</td></tr>
    </c:forEach>
  </tbody>
</table>
<script src="<c:url value='/assets/jquery.min.js'/>"></script>
<script>
  jQuery('#member').on('input', function () {
    var query = this.value;
    jQuery('tbody tr').each(function () {
      jQuery(this).toggle(jQuery(this).children().first().text().indexOf(query) === 0);
    });
  });
</script>
</body></html>
