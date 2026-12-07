# GENESIS G80 3D SHOWROOM

## 다운로드 후 바로 실행

GitHub에서 **Code → Download ZIP**을 선택하고 압축을 풉니다. 프로젝트 최상단의 **index.html**을 Edge 또는 Chrome으로 열면 쇼룸이 실행됩니다. CSS, JavaScript, 차량 GLB가 이 파일에 들어 있어 인터넷, 로컬 서버, Node.js 설치 없이 사용할 수 있습니다.

개발 소스 또는 차량 모델을 수정한 뒤에는 `npm ci`와 `npm run build:standalone`으로 최상단 HTML을 다시 만듭니다. HTTP 배포용 파일은 dist/에 있습니다.


제네시스 G80 3세대 부분변경을 참고하는 비공식 개인 개발 프로젝트입니다. **2단계 기본 차체**는 Blender에서 생성한 GLB를 Three.js로 표시합니다. 이전 절차형 모델의 소스도 보관합니다.

## 이전 프로토타입 기록

이전 프로토타입의 소스는 아래 명령으로 별도 번들링할 수 있습니다. 현재 쇼룸은 문서 하단의 2단계 실행 방법을 사용합니다.
- 소스 수정 후에는 프로젝트 폴더에서 `npm ci`를 실행하고 아래 명령으로 번들을 갱신합니다.

```powershell
.\node_modules\.bin\esbuild.cmd studio.js --bundle --format=iife --outfile=dist/studio.js
```

프로토타입은 드래그, 확대, 전·측·후면 전환, 자동 회전, 차체 색상, 휠 및 타이어 선택을 지원합니다. 이 모델과 옵션은 초기 시각화용입니다.

## 개발 환경

| 항목 | 확인 결과 |
|---|---|
| OS 및 GPU | Windows, NVIDIA GeForce GT 1030 |
| JavaScript | Node.js 26.13.0, npm 11.20.0 |
| 3D 및 번들 | Three.js 0.180.0, esbuild 0.25.10 |
| Git | Git 2.55.0, GitHub CLI 실행 파일 확인, 저장소 원격 미등록 |
| Python | 3.12.10, Blender 내장 Python과 별도 |
| Blender | 공식 4.5.17 LTS Windows 포터블 사용 |
| Vite | 프로젝트 의존성에 없음 |

[Blender LTS Windows 설치 프로그램 또는 포터블 ZIP](https://www.blender.org/download/lts/)을 설치했다면 `blender --version`으로 확인합니다. 포터블은 압축 해제 후 `blender.exe` 절대 경로를 사용합니다. Blender Python API는 Blender 내부에서 실행합니다. 5단계에서 [Vite](https://vite.dev/guide/)로 이전할 때 `npm install -D vite`를 실행하고 개발·빌드 명령을 추가합니다. GitHub 원격은 프로젝트 소유 계정과 저장소가 결정되면 연결합니다.

## 문서

[조사](RESEARCH.md) · [시스템 설계](DESIGN.md) · [모델링](MODELING.md) · [UI](UI_GUIDE.md) · [작업 계획](TASKS.md) · [진행 상황](PROGRESS.md) · [테스트](TEST_REPORT.md) · [라이선스](LICENSES.md)


## 2단계 쇼룸과 모델 제작

Blender GLB가 HTTP로 로드되므로 프로젝트 폴더에서 아래처럼 실행합니다.

```powershell
npm ci
npm run build
python -m http.server 8765 --bind 127.0.0.1 --directory dist
```

브라우저에서 `http://127.0.0.1:8765`를 엽니다. 배포 산출물은 `dist/`입니다. 기존 절차형 모델 소스는 `studio.js`에 있습니다.

[Blender 공식 4.5 LTS 포터블](https://www.blender.org/download/release/Blender4.5/blender-4.5.17-windows-x64.zip/)로 모델과 렌더를 다시 생성할 수 있습니다.

```powershell
& 'blender.exe의 절대 경로' -b --python-exit-code 1 --python scripts/build_g80.py
& 'blender.exe의 절대 경로' -b models/g80_base.blend --python-exit-code 1 --python tests/verify_g80.py
npm run build
```

`-- --no-render`를 빌드 스크립트 호출에 추가하면 BLEND와 GLB만 생성합니다. 브라우저 재검사는 실행 중인 로컬 서버와 Playwright Core가 있을 때 `node tests/showroom.mjs`로 실행합니다. 선택적으로 `G80_PLAYWRIGHT`에 설치된 모듈 경로, `G80_EDGE`에 Edge 실행 파일 경로를 지정할 수 있습니다.


## 3단계 추가 기능

차량 설정의 **도어와 트렁크**에서 개별 열림과 4개 도어 동시 열림을 사용할 수 있습니다. **조명**에서 전·후면 발광을 전환하고 **3D 장면 PNG 저장**으로 현재 색과 구도, 개폐 상태가 들어간 이미지를 받습니다. 초기화는 부품과 조명 상태도 복원합니다. 현재 결과 이미지와 이전 단계 비교 이미지는 PROGRESS.md에 구분해 기록했습니다.

## 4단계 쇼룸 사용

상단 탭으로 차량 정보와 모델링 분석을 전환합니다. 커스터마이징 패널에서 설정을 펼치고, 하단에서 자동 회전과 카메라 복원, PNG 저장, 전체 화면, 설정 초기화를 실행합니다. Full HD 저장 시 현재 구도를 유지하기 위해 화면 비율에 따라 배경 여백을 채웁니다. 처음 방문한 브라우저에는 모델 로딩 후 조작 안내가 표시됩니다.
