var URL_HRY = "https://siskova-bitva.petrzavorka.workers.dev/tv/";
function konec() { try { tizen.application.getCurrentApplication().exit(); } catch (e) {} }
function zkus() {
  var p = document.getElementById("p");
  var i = new Image();
  i.onload = function () { try { sessionStorage.setItem("sisky_byl", "1"); } catch (e) {} location.href = URL_HRY; };
  i.onerror = function () { p.innerHTML = "Hra se nenačetla. Je televize připojená k internetu?<br>Zkouším znovu…"; setTimeout(zkus, 4000); };
  i.src = "https://siskova-bitva.petrzavorka.workers.dev/tex/snih.jpg?t=" + Date.now();
}
document.addEventListener("keydown", function (e) { if (e.keyCode === 10009) konec(); });
var byl = null; try { byl = sessionStorage.getItem("sisky_byl"); } catch (e) {}
if (byl) konec(); else zkus();   // návrat tlačítkem Zpět ze hry = ukončit aplikaci
