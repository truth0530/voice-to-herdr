# voice-to-herdr

> **보관된 저장소입니다.** 더 고치지 않습니다. 맥에서 새로 시작한다면 기능이 더 많은 전체판 [herdr-voice-mcp](https://github.com/truth0530/herdr-voice-mcp)를 쓰세요.
> 서버를 윈도우 PC에서 돌리는 설치는 전체판에 없고 여기에만 있습니다.

[herdr](https://herdr.dev) 안에서 돌고 있는 코딩 에이전트(Claude Code, Codex 등)를 **Claude 앱 음성 통화**로
확인하고 지시할 수 있게 해 주는 Claude 스킬과 작은 MCP 서버입니다. 맥과 윈도우에서 동작합니다.

```
Claude 앱(음성) → Tailscale Funnel(https) → 내 컴퓨터 127.0.0.1 의 MCP 서버 → herdr CLI → 에이전트
```

음성으로 할 수 있는 것(도구 18개):

| 종류 | 도구 | 하는 일 |
|---|---|---|
| 읽기(항상 켜짐) | `standup` | 모든 에이전트의 상태(승인 대기·작업 중·완료·대기) 요약 |
| | `read_agent` | 한 에이전트의 최근 터미널 화면 읽기 |
| | `needs_me` | 나를 기다리는 것 한 번에: 승인·답변 대기 pane(화면 끝부분), 끝났는데 아직 안 본 pane, 작업 중 개수 |
| | `wait_needs_me` | 어떤 pane이 끝나거나 승인을 기다리게 될 때까지 기다렸다 알려 주기(분 단위도 가능) |
| | `space_map` | 스페이스 안의 탭·pane 구조와 좌표, 에이전트 상태 |
| | `pane_screen` | 에이전트가 없는 칸까지, 아무 pane의 지금 화면 읽기 |
| 지시·조작(`allowPrompt=true`일 때만) | `prompt_agent` | 한 에이전트에 지시 보내기 |
| | `show_space` | 이 컴퓨터의 herdr 화면을 다른 스페이스·탭·pane으로 넘기기 |
| | `space_open` / `tab_open` / `pane_split` | 새 스페이스·탭·pane 만들기(에이전트도 같이 띄울 수 있음) |
| | `pane_label` | pane 이름을 `좌표 스페이스 도구 설명` 형식으로 붙이기 |
| | `herdr_rename` | 스페이스·탭 이름 바꾸기 |
| | `pane_arrange` | 크게 보기·원래대로, 넓게·좁게·높게·낮게, 자리 바꾸기, 새 탭·스페이스로 옮기기 |
| | `agent_stop` / `agent_open` | 작업 중인 에이전트 멈추기(Esc 한 번), 빈 칸에 에이전트 켜기 |
| | `close_check` → `close_run` | pane·탭·스페이스 닫기(확인번호 2단계) |

조작 도구는 이 서버가 도는 컴퓨터의 herdr에만 적용됩니다. `remotes`의 다른 머신은 standup·read_agent·needs_me·prompt_agent로만 다룹니다.

## 쓰는 법

Claude Code 같은 에이전트에게 이렇게 말하면 됩니다.

> 이 저장소의 SKILL.md를 읽고 그대로 따라 해서 내 컴퓨터의 herdr를 Claude 음성에 연결해 줘: https://github.com/truth0530/voice-to-herdr

또는 스킬로 설치:
```sh
git clone https://github.com/truth0530/voice-to-herdr ~/.claude/skills/voice-to-herdr
```
그 뒤 "herdr를 Claude 음성에 연결해 줘"라고 하면 Claude가 [SKILL.md](SKILL.md)를 따라 서버 설치, 서비스 등록,
Tailscale Funnel 설정까지 하고, 로그인·권한 허용·커넥터 등록처럼 사용자가 직접 눌러야 하는 단계는 자세히 안내합니다.

막히면 [references/troubleshooting.md](references/troubleshooting.md)를 보세요(컴퓨터 이전 후 주소 변경, Funnel 권한, 포트 충돌, 윈도우 등).
음성 모드에서 지시 보내기마다 허용 창이 뜨면 [docs/voice-mode-allow-prompt.md](docs/voice-mode-allow-prompt.md)를 보세요.

## 지시를 보낼 때마다 승인 창이 뜰 때

먼저 claude.ai의 커넥터 → herdr → 도구 권한에서 `prompt_agent`를 "항상 허용"으로 바꿔 봅니다. 그래도 매번 묻고 "한 번만 허용"만
나오면 아래 설정을 쓸 수 있습니다.

지시 보내기 도구(`prompt_agent`)는 "되돌리기 어려운 작업"(MCP `destructiveHint: true`)으로 표시돼 있습니다. 보낸 지시가
파일 삭제나 배포로 이어질 수 있어서입니다. Claude 앱은 이렇게 표시된 도구에 "한 번만 허용"만 보여 주고 매번 물을 수 있습니다.
설정 `markPromptAgentNonDestructive`(기본 `false`)를 켜면 이 도구 하나만 `destructiveHint: false`로 알립니다. 쓰기 도구라는
표시(`readOnlyHint: false`)와 다른 도구의 표시는 바뀌지 않습니다.

**위험을 이해한 사람만 켜세요.** 승인 창이 사라지면 음성이 잘못 알아들은 말이나, 다른 에이전트 화면 속 문장에 속은 지시가
사람이 막을 틈 없이 그대로 실행될 수 있습니다. 파일 삭제, 배포, 메시지 발송도 포함됩니다. Claude에게 문장을 먼저 읽고 확인받으라는
안내는 남지만, 강제로 막아 주지는 못합니다.

켜기(서버 폴더에서):
```sh
node setup-config.mjs --mark-prompt-agent-non-destructive true
```
그 뒤 서비스를 재시작하고(맥 `launchctl kickstart -k gui/$(id -u)/<서비스 이름>`, 윈도우 `windows-service.ps1 -Action restart`),
`node check.mjs`에 `prompt_agent: destructiveHint=false`가 나오는지 봅니다. claude.ai 커넥터에서 도구 목록을 새로고침하고, `prompt_agent`를
"항상 허용"으로 둔 뒤 **새 대화**에서 시험합니다. 끄려면 `false`로 바꾸고 같은 순서를 거칩니다.

**효과는 보장되지 않습니다.** 승인 창을 띄울지는 Claude 앱이 정합니다. 글자 대화에서는 줄었다는 보고가 있지만, 안드로이드 음성
모드에서는 `destructiveHint: false`인 도구도 매번 물었다는 보고가 있습니다(2026년 12월, 앱 1.261205.13).
확인된 것과 추정은 [docs/voice-mode-allow-prompt.md](docs/voice-mode-allow-prompt.md)에 나눠 적었습니다.

## 준비물
- herdr가 설치된 맥 또는 윈도우 PC
- Node.js 20 이상
- Tailscale 계정(무료 개인 플랜으로 충분)
- Claude 계정(Free는 커스텀 커넥터 1개까지, Pro·Max·Team·Enterprise 가능)
- **Funnel은 443으로 열어야 합니다.** claude.ai 커넥터는 포트가 붙은 주소(`:8443` 등)에 연결하지 못합니다(Anthropic 문서).
  443을 이미 다른 서비스가 쓰고 있으면 그 서비스를 다른 방법으로 옮기거나(다른 기기의 443 등) 하나만 선택해야 합니다.

## 보안
- 서버는 127.0.0.1에만 열리고, 바깥에서는 Funnel 주소 + 64자 토큰 경로로만 들어올 수 있습니다.
- 커넥터 주소(`.../mcp/<토큰>`)는 비밀번호처럼 다루세요. 새면 `node setup-config.mjs --new-token`으로 바꾸고 다시 등록합니다.
- 지시 보내기와 herdr 조작(`allowPrompt`)은 기본 꺼짐입니다. 꺼져 있으면 조작 도구는 herdr에 아무것도 보내지 않고
  `Changing herdr is turned off (config allowPrompt=false). Read-only mode.`라고 답합니다.
- `markPromptAgentNonDestructive`도 기본 꺼짐입니다. 켜면 지시 보내기의 승인 창이 줄어들 수 있는 대신, 잘못 들은 말이나 화면 속 문장이 그대로
  실행될 수 있습니다.
- 일부러 넣지 않은 것: 임의 셸 명령 실행, 승인 창 누르기(승인은 컴퓨터 앞에서), 지시 문장 속 키 입력(제어 문자는 지움).
  조작 도구가 보내는 키는 멈추기용 Esc(작업 중일 때만)와 빈 셸 입력줄 지우기용 Ctrl+C뿐이고, 입력하는 명령은
  `claude`·`codex`·`gemini`·`agy` 낱말뿐입니다. 승인 대기(blocked) pane에는 키도 지시도 보내지 않습니다.
- 닫기는 `close_check`가 무엇이 닫히는지와 확인번호(5분, 한 번만)를 주고, 사용자가 "응"한 뒤의 `close_run`에서만 닫습니다.
  확인 뒤 안의 상태가 바뀌었으면 닫지 않습니다. 닫기 전에 안에 있던 대화 번호를 서버 로그에 남깁니다.
- Team/Enterprise의 조직 커넥터로 등록하면 조직의 다른 멤버도 내 에이전트를 볼 수 있습니다. 개인 계정에 등록하세요.
- 에이전트 화면과 제목은 신뢰할 수 없는 글로 표시해 Claude에 넘깁니다.
- 로그에는 토큰·지시 문장·터미널 출력을 남기지 않습니다.
- 윈도우에서는 설정 파일(`%APPDATA%\voice-to-herdr\config.json`, 토큰이 들어 있음)의 권한을 `setup-config.mjs`가
  현재 계정만 읽고 쓰게 좁힙니다(윈도우는 폴더 상속 권한이 기본이라 다른 계정에도 열려 있을 수 있습니다). 경고가 나오면 안내된 `icacls` 명령을 실행하세요.

## 검증 범위
- 확인함(맥): 서버 실행, 자체 시험(`check.mjs`), 설정·주소 스크립트, 잘못된 토큰·입력 처리.
- 확인함(맥, herdr 0.9.5): 조작 도구 전부를 시험용 스페이스 안에서 실제로 실행(만들기·이름·정리·닫기 2단계).
  `agent_open`의 실제 에이전트 띄우기는 가짜 herdr 시험으로만 확인했고, 실제 herdr에서는 거절 경로만 확인했습니다.
- 단위·종단 시험: `cd server && npm test`(가짜 herdr로 도구별 herdr 인자, allowPrompt=false 차단, 닫기 2단계).
  종단 시험은 맥·리눅스에서만 돌고 윈도우에서는 건너뜁니다.
- 확인함(윈도우 11 실제 PC): 서버 실행, 자체 시험(`check.mjs`), 작업 스케줄러 등록·상태·재시작, 설정 파일 권한 제한.
- 아직 안 함: 윈도우에서 443 Funnel 공개 이후 단계, Claude 앱 커넥터를 거친 끝까지 연결 시험(맥·윈도우 모두). 커넥터는 443 주소만 연결된다(8443 등 포트가 붙은 주소는 안 됨).
  커넥터 메뉴 이름은 문서를 바탕으로 작성했습니다. 막히면 이슈로 알려 주세요.

## 파일
| 경로 | 내용 |
|---|---|
| `SKILL.md` | Claude가 따라 하는 설정 절차 |
| `references/troubleshooting.md` | 증상별 해결법 |
| `server/server.mjs` | MCP 서버(도구 등록, HTTP) |
| `server/lib/*.mjs` | herdr 조작 도구 구현(layout: 열기·쪼개기·이름·닫기, control: 구조·화면·멈춤·켜기·이름 바꾸기·정리, focus: 화면 전환, needs: 기다리는 것) |
| `server/test/` | `npm test` 시험(가짜 herdr 포함) |
| `server/setup-config.mjs` | 설정 파일 만들기(토큰을 화면에 찍지 않음) |
| `server/check.mjs` | 자체 시험 |
| `server/show-url.mjs` | 커넥터 주소 만들기(클립보드로 보냄) |
| `server/config.example.json` | 설정 형식 예시 |
| `templates/macos-launchagent.plist` | 맥 상시 실행 |
| `templates/windows-*.cmd/.vbs/.ps1` | 윈도우 상시 실행(창 없이), 등록, 상태·재시작·중지 |

## 라이선스
MIT
