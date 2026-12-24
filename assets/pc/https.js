/* the certificate is trusted already when a picture from the encrypted address loads */
const url = document.getElementById("go").href;
function look() {
  const dot = new Image();
  dot.onload = () => location.replace(url);
  dot.onerror = () => setTimeout(look, 4000);
  dot.src = url + "ok.svg?" + Date.now();
}
look();
