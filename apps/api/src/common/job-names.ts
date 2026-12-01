/**
 * 모듈 둘이 같이 쓰는 작업 이름 (한 곳에서만 정한다). 넣는 쪽(indexer)과 처리하는 쪽(errand-actions)이 서로를 import할 수 없어서 여기 둔다.
 * 결제, 환불 로그를 판정하는 작업: 로그만 믿고 상태를 옮기지 않고 카드 값과 맞는지 payment.judge가 본다.
 */
export const JOB_CHAIN_LOG = "errand.chain_log";
