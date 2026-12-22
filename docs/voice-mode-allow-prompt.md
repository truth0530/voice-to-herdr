# Claude 음성 모드에서 herdr 지시 보내기마다 허용 창이 뜨는 이유 (2026-11-26)
## 결론
- 1순위: 음성 모드가 커스텀 커넥터의 '쓰기' 도구(prompt_agent)에 대해 '항상 허용' 설정을 무시하고 '한 번만 허용'만 띄우는 현상. 2026-11-10 GitHub 이슈 anthropics/claude-ai-mcp #1245로 보고됐고 아직 미해결. 읽기는 그냥 되고 지시 보내기만 매번 묻는 증상과 같음.
- 2순위: 서버가 prompt_agent에 `_meta["anthropic/requiresUserInteraction"]: true`를 보내면 앱이 '항상 허용' 버튼을 숨김.
- 그 밖: 설정이 '항상 허용'이 아니라 '항상 확인', 커넥터 중복, 저장 설정 초기화 버그, 조직 정책.
## 확인 순서
1. 허용 창의 '세부 정보 보기'에서 어떤 도구인지 확인
2. 웹이나 데스크톱의 커넥터 > herdr > 권한에서 prompt_agent가 정확히 '항상 허용'인지, herdr가 두 개 이상 있지 않은지 확인
3. 서버 폴더에서 `grep -rn requiresUserInteraction .` 실행. 있으면 지우고 서버 재시작, 커넥터 메뉴에서 '도구 목록 새로고침'
4. 같은 폰에서 음성 말고 텍스트 채팅으로 같은 지시를 해 보기. 텍스트는 바로 되고 음성만 묻는다면 지금은 설정으로 고칠 수 없음(Anthropic 수정 필요). 우회책은 키보드 받아쓰기+텍스트 채팅
## 주의
- 지시 보내기를 항상 허용하면 확인 없이 터미널에 명령이 감. 커넥터 주소는 비밀번호처럼 다루기.

## 추가 확인 (2026-12-22): `destructiveHint` 표시의 영향
이 서버는 `prompt_agent`를 `readOnlyHint: false`, `destructiveHint: true`로 알린다.

**문서로 확인된 것**
- MCP 규격: 표시는 힌트일 뿐이고 강제력이 없다. `destructiveHint`는 적지 않으면 `true`로 본다.
- Anthropic 문서(https://claude.com/docs/connectors/building/review-criteria): Claude가 이 힌트로 언제 확인을 물을지 정할 수 있고, 되돌리기
  어려운 도구에는 확인을 요구할 수 있다고 적혀 있다. 실제 동작은 사용자·조직·대화 설정에 따라 다르다고 한다.
- 어느 앱에서 "항상 허용"보다 이 표시가 우선하는지는 문서에 없다.

**다른 사용자의 보고로만 확인된 것**
- claude.ai에서 `destructiveHint: true`인 "스레드에 보내기" 도구는 "항상 허용"이어도 매번 "한 번만 허용"만 나왔다(pingdotgg/t3code #50008).
- iOS 음성 모드에서도 같은 차이가 보고됐다(kaperkunde/pcp #52).
- 반대로 안드로이드 앱 1.261205.13의 음성 모드에서는 `destructiveHint: false`인 쓰기 도구도 매번 물었다. 같은 앱의 글자 대화는 묻지 않았다
  (anthropics/claude-ai-mcp #1245, 2026년 12월, 미해결).

**추정**
- 글자 대화에서 매번 묻는다면 표시가 원인일 가능성이 크고, `markPromptAgentNonDestructive`가 도움이 될 수 있다.
- 음성 모드에서만 묻는다면 앱 쪽 문제일 가능성이 크고, 이 설정을 켜도 그대로일 수 있다.

이 저장소에서는 서버가 알리는 값이 바뀌는 것까지만 시험했다. 실제 안드로이드 앱에서 승인 창이 줄어드는지는 시험하지 않았다.
켜는 방법과 위험은 README의 "지시를 보낼 때마다 승인 창이 뜰 때"를 본다.
