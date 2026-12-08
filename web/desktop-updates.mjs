const button = document.getElementById('desktop-update');

if (window.gspecUpdates) {
  const labels = {
    available: '업데이트', downloading: '다운로드 중', ready: '설치 준비됨', installing: '설치 중',
    'verification-failed': '설치 파일 검증 실패', 'download-failed': '다운로드 재시도',
  };
  window.gspecUpdates.watch((status) => {
    button.hidden = !status;
    button.textContent = status ? `${status.tag} ${labels[status.phase]}` : '';
  });
  button.addEventListener('click', () => window.gspecUpdates.open());
}
