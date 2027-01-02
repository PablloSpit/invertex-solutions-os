/**
 * Abertura do app: a logo oficial monta peça por peça, o nome entra em
 * seguida e a tela revela o Dashboard. As peças são recortes do próprio PNG
 * da marca (nada redesenhado). Só na partida a frio e direto no Dashboard; no APK 2.14+ a abertura já é nativa, então a web não repete:
 * a marca em sessionStorage some quando o app fecha. Começa direto nas peças
 * montando, sem logo grande estática, e montagem do IN mais lenta, nome na velocidade padrão, termina em cerca de 3,4 s pelo CSS,
 * mesmo se o resto da página demorar ou falhar; endOpening() não corta antes
 * de as peças e o nome terminarem de montar.
 */
const LOGO: [string, string][] = [
  ["blue", "29.3% 24.41%, 32.81% 25.59%, 41.02% 22.95%, 48.83% 22.27%, 57.62% 23.24%, 66.41% 27.83%, 74.22% 38.09%, 76.37% 46.88%, 74.22% 56.64%, 65.23% 68.95%, 67.38% 69.53%, 79.59% 59.77%, 85.74% 49.32%, 100% 39.06%, 100% 0%, 29.3% 0%"],
  ["left", "0% 0%, 29.3% 0%, 29.3% 24.41%, 32.81% 25.59%, 41.02% 22.95%, 48.83% 22.27%, 57.62% 23.24%, 57.62% 27.15%, 46.88% 28.81%, 37.11% 32.23%, 29.3% 39.06%, 23.44% 46.88%, 22.95% 52.25%, 21.39% 60.55%, 22.66% 67.38%, 24.41% 72.75%, 0% 72.75%"],
  ["down", "22.95% 52.25%, 25.39% 52.25%, 27.83% 58.59%, 31.05% 64.65%, 39.16% 68.95%, 42.29% 69.53%, 53.22% 72.27%, 64.45% 69.53%, 67.38% 69.53%, 79.59% 59.77%, 85.74% 49.32%, 100% 49.32%, 100% 100%, 0% 100%, 0% 72.75%, 24.41% 72.75%, 22.66% 67.38%, 21.39% 60.55%"],
  ["up", "30.27% 40.53%, 40.72% 32.71%, 40.72% 69.53%, 39.16% 68.95%, 30.47% 63.96%"],
  ["up", "40.72% 32.71%, 63.48% 32.23%, 71.78% 36.62%, 71.78% 59.77%, 56.15% 50.49%, 50.98% 46.29%, 45.31% 50.78%, 50.98% 55.47%, 50.98% 56.93%, 51.76% 62.5%, 42.29% 69.53%, 40.72% 69.53%"],
  ["pop", "50.98% 46.29%, 55.86% 50.78%, 50.98% 55.47%, 45.31% 50.78%"],
  ["up", "50.98% 57.03%, 51.07% 56.15%, 56.45% 51.27%, 71% 59.96%, 71% 62.5%, 65.62% 68.36%"],
];
const NAME = [
  "0% 0%, 3.906% 0%, 3.906% 70.72%, 0% 70.72%",
  "3.906% 0%, 16.27% 0%, 19.42% 22.65%, 19.42% 70.72%, 3.906% 70.72%",
  "16.27% 0%, 37.08% 0%, 33.6% 25.41%, 33.6% 70.72%, 19.42% 70.72%, 19.42% 22.65%",
  "37.08% 0%, 48.96% 0%, 46.5% 14.64%, 47.14% 27.62%, 47.14% 70.72%, 33.6% 70.72%, 33.6% 25.41%",
  "48.96% 0%, 61.42% 0%, 59.76% 12.71%, 60.14% 14.92%, 63.14% 41.44%, 63.14% 70.72%, 47.14% 70.72%, 47.14% 27.62%, 46.5% 14.64%",
  "61.42% 0%, 74.26% 0%, 71.59% 16.02%, 71.59% 70.72%, 63.14% 70.72%, 63.14% 41.44%, 60.14% 14.92%, 59.76% 12.71%",
  "74.26% 0%, 82.77% 0%, 88.55% 33.7%, 82.56% 70.72%, 71.59% 70.72%, 71.59% 16.02%",
  "82.77% 0%, 100% 0%, 100% 70.72%, 82.56% 70.72%, 88.55% 33.7%",
  "0% 70.72%, 100% 70.72%, 100% 100%, 0% 100%",
];

const START = `(function(){try{var r=document.documentElement,s=sessionStorage,
cold=!s.getItem("abertura");s.setItem("abertura","1");
var app=/InVertexApp\\/(\\d+)\\.(\\d+)/.exec(navigator.userAgent);
if(app&&(+app[1]>2||(+app[1]===2&&+app[2]>=14)))return;
if(!cold||location.pathname!=="/dashboard"||matchMedia("(prefers-reduced-motion: reduce)").matches)return;
var wait=2,set=function(v){if(v)r.setAttribute("data-abertura",v);else r.removeAttribute("data-abertura")};
set("carregando");
var late=setTimeout(function(){wait=-1;set("")},250);
["logo","nome"].forEach(function(n){var i=new Image();i.onload=function(){
if(--wait===0&&r.getAttribute("data-abertura")==="carregando"){clearTimeout(late);
r.setAttribute("data-abertura-inicio",String(performance.now()));set("monta");
setTimeout(function(){set("");r.removeAttribute("data-abertura-inicio")},3400)}};i.src="/brand/abertura-"+n+".png"})
}catch(e){}})()`;

export function AppOpening() {
  return (
    <>
      <div id="abertura" aria-hidden="true">
        <div className="abertura-logo">
          {LOGO.map(([from, shape], index) => (
            <i key={shape} className={`from-${from}`}
              style={{ clipPath: `polygon(${shape})`, animationDelay: `${index * 130}ms` }} />
          ))}
        </div>
        <div className="abertura-nome">
          {NAME.map((shape, index) => (
            <i key={shape}
              style={{ clipPath: `polygon(${shape})`, animationDelay: `${1500 + index * 60}ms` }} />
          ))}
        </div>
      </div>
      <script dangerouslySetInnerHTML={{ __html: START }} />
    </>
  );
}

