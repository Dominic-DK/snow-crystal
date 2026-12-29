# 눈결정이 자라는 곳

온도와 습도를 주면 물 분자가 얼음에 붙어 눈결정으로 자라는 과정을 계산해 보여 주는 웹페이지.

![다 자란 눈결정](assets/og.jpg)

- 바로 보기: https://dominic-dk.github.io/snow-crystal/
- 내려받아 보기: `dist/index.html` 을 브라우저로 연다. 파일 하나로 되어 있어 서버나 인터넷이 필요 없다. WebGL2를 쓴다.
- 만들기: `npm install` 뒤 `npm run build`. C 코드를 웹어셈블리로 바꿀 때 Apple clang 과 rustup 에 딸린 wasm-ld 를 쓴다.
- 시험: `npm test`. 설치된 Chrome 을 띄워 실제로 조작해 본다. 약 6분 걸린다. 하나만 돌리려면 `node test/이름.mjs`.
- 화면의 글을 바꾸면 `node tools/font.mjs <Noto Sans KR 가변 글꼴 파일>` 로 글꼴을 다시 뽑는다.
- 자라는 계산을 바꾸면 `node tools/minis.mjs` 로 지도의 작은 결정을 다시 키운다(약 1분 반). 잊으면 만들 때와 시험에서 알려 준다.

| 파일 | 하는 일 |
| --- | --- |
| `src/flake.c` | 결정이 옆과 위아래로 자라고 줄어드는 계산, 그리기용 지도 |
| `src/climate.js` | 온도와 습도에서 자라는 방향과 빠르기를 정한다 |
| `src/grow.js`, `src/worker.js` | 한 걸음씩 키우고 되돌리기 |
| `src/molecules.js` | 표면에 물 분자가 붙고 떠나는 계산, 어는 물방울 |
| `src/ice.js`, `src/beads.js`, `src/haze.js` | 얼음과 분자 그리기, 밝은 곳의 번짐 |
| `src/app.js`, `src/chart.js` | 화면과 조작, 온습도 지도 |
| `tools/minis.mjs` | 지도에 놓을 작은 결정을 미리 끝까지 키워 `assets/minis.webp` 로 그린다 |

마를 때는 자랄 때와 같은 확산 계산을 거꾸로 쓴다. 얼음 표면에서 공기로 퍼져 나가는 수증기를 풀고 많이 잃는 칸부터 없애므로, 튀어나온 끝과 모서리가 먼저 사라지고 가운데가 끝까지 남는다. 위아래로 얇아지는 정도만 어림이다(`dry`, `thin` 함수).

분자 계산은 붙는 일과 떠나는 일이 서로 정확히 거꾸로가 되게 짰다. 떠도는 분자가 얼음에 닿은 빈자리에 들어서면 정해진 확률로 붙고, 붙은 분자는 이웃이 적을수록 자주 그 자리에서 다시 날아오른다. 그래서 온도마다 맞춘 값 없이도 습도 100%에서 붙는 수와 떠나는 수가 같다(`test/molecules.mjs`).

시험이 보는 것: `spine` 처음부터 끝까지 한 바퀴, `molecules` 분자 계산, `diagram` 온습도에 따른 모양과 빠르기를 실험 기록과 견줌, `facts` 화면에 적힌 수와 설명이 맞는지, `live` 도중에 조건을 바꾸면 그 뒤만 달라지는지, `link` 고른 자리와 분자 화면, `controls` 지도와 되감기, `page` 화면 크기·손가락·키보드, `edge` 습도 100%와 다 사라진 뒤, `dry` 마른 공기에서 끝부터 줄어 끊긴 곳 없이 사라지는지, `wall` 벽이 서거나 판이 두 장으로 갈라진 결정에 구멍이 없는지, `move` 결정을 돌리는 동안 잔상이 남지 않는지, `perf` 속도(다른 일을 멈추고 혼자 돌린다).

글꼴은 Noto Sans KR에서 화면에 쓰는 글자만 뽑은 것이고 SIL Open Font License 1.1을 따른다(`assets/OFL.txt`).
