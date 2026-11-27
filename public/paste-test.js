const HTML =
  "<p>1. 관련: 2026학년도 학교교육과정 운영 계획</p>" +
  "<p>2. 위 호와 관련하여 아래와 같이 연수를 실시하고자 합니다.</p>" +
  '<table border="1" style="border-collapse:collapse">' +
  "<tr><th>구분</th><th>일시</th><th>장소</th></tr>" +
  "<tr><td>교직원 연수</td><td>2026. 3. 4.(수)</td><td>시청각실</td></tr>" +
  '<tr><td colspan="2">비고: 전 교직원 참석</td><td>-</td></tr>' +
  "</table>";

const TEXT =
  "1. 관련: 2026학년도 학교교육과정 운영 계획\n" +
  "2. 위 호와 관련하여 아래와 같이 연수를 실시하고자 합니다.\n" +
  "구분\t일시\t장소\n" +
  "교직원 연수\t2026. 3. 4.(수)\t시청각실\n" +
  "비고: 전 교직원 참석\t\t-\n";

const status = document.getElementById("status");

document.getElementById("copy").addEventListener("click", async () => {
  try {
    await navigator.clipboard.write([
      new ClipboardItem({
        "text/html": new Blob([HTML], { type: "text/html" }),
        "text/plain": new Blob([TEXT], { type: "text/plain" }),
      }),
    ]);
    status.textContent = "복사했습니다. 기안 프로그램에 붙여 넣어 보세요.";
  } catch (e) {
    status.textContent = "복사하지 못했습니다: " + e.message;
  }
});
