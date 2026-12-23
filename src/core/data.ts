import type { BodyKey, Element, Feature, Form, Rank, TrainKey, Vow } from './types'

export const RANKS: { name: string; bounty: string; budget: number }[] = [
  { name: '루키', bounty: '3,000만', budget: 18 },
  { name: '신예', bounty: '1억 2,000만', budget: 28 },
  { name: '강자', bounty: '5억', budget: 40 },
  { name: '괴물', bounty: '15억', budget: 54 },
  { name: '전설', bounty: '50억', budget: 70 },
]
export const MAX_RANK: Rank = 4
export const AXIS_COST = [0, 1, 2, 4, 6, 9]
export const TRAIN_COST = [0, 1, 2, 3, 4, 6, 8, 10, 12]
export const MAX_VOWS = 2
export const MAX_FEATURES = 3

/** 각 속성은 목록에서 바로 다음 속성에 강하고, 마지막은 처음에 강하다. */
export const ELEMENTS: Element[] = ['fire', 'steel', 'ice', 'wind', 'thunder', 'shadow']
export const ELEMENT_INFO: Record<Element, { name: string; gain: string; loss: string; color: string; words: string[] }> = {
  fire: { name: '불꽃', gain: '맞으면 3초간 불탄다 (피해 35% 추가)', loss: '맞는 순간의 피해 -15%', color: '#e8401c', words: ['작열', '홍련', '업화', '용암'] },
  steel: { name: '강철', gain: '시전 중에는 맞아도 끊기지 않는다', loss: '재사용 대기 +28%', color: '#5f7484', words: ['철산', '강체', '흑철', '파성'] },
  ice: { name: '얼음', gain: '1.5초간 이동 속도를 35% 늦춘다', loss: '시전 시간 +12%', color: '#1787d1', words: ['빙결', '설원', '한월', '서리'] },
  wind: { name: '바람', gain: '훨씬 멀리 날려 보낸다', loss: '피해 -5%', color: '#12965a', words: ['질풍', '천풍', '회오리', '진공'] },
  thunder: { name: '번개', gain: '시전 시간 -25%', loss: '사거리와 범위 -13%', color: '#d99a00', words: ['뇌명', '벽력', '전광', '낙뢰'] },
  shadow: { name: '그림자', gain: '준 피해의 26%만큼 회복', loss: '쓸 때마다 체력 1.5% 소모', color: '#6a35b5', words: ['암야', '흑월', '심연', '나락'] },
}
export const beats = (a: Element, b: Element) => ELEMENTS[(ELEMENTS.indexOf(a) + 1) % ELEMENTS.length] === b

interface FormBase {
  name: string; desc: string; word: string; rangeLabel: string
  damage: number; hits: number; range: number; radius: number; cast: number; active: number; recover: number
  cd: number; speed: number; delay: number; stun: number; knock: number; energy: number; vows: Vow[]
}
const ALL: Vow[] = ['blood', 'desperate', 'whiff', 'once', 'charge', 'close', 'shout', 'exhaust']
export const FORMS: Record<Form, FormBase> = {
  barrage: { name: '난타', desc: '앞을 향해 주먹을 쏟아붓는다', word: '난무', rangeLabel: '사거리', damage: 165, hits: 9, range: 3.3, radius: 0, cast: .18, active: .85, recover: .15, cd: 7.5, speed: 0, delay: 0, stun: .16, knock: 7, energy: 24, vows: ALL },
  strike: { name: '늘어나는 일격', desc: '먼 곳까지 뻗는 한 방', word: '강권', rangeLabel: '사거리', damage: 128, hits: 1, range: 6.2, radius: .62, cast: .3, active: .16, recover: .2, cd: 6.5, speed: 0, delay: 0, stun: .4, knock: 13, energy: 20, vows: ALL },
  dash: { name: '돌진', desc: '몸을 날려 부딪친다', word: '돌파', rangeLabel: '돌진 거리', damage: 100, hits: 1, range: 6, radius: .85, cast: .12, active: .3, recover: .14, cd: 8, speed: 23, delay: 0, stun: .45, knock: 8, energy: 20, vows: ALL },
  projectile: { name: '탄', desc: '기운을 뭉쳐 쏜다', word: '포', rangeLabel: '사거리', damage: 105, hits: 1, range: 11.5, radius: .45, cast: .22, active: 0, recover: .12, cd: 5.2, speed: 16, delay: 0, stun: .22, knock: 6, energy: 18, vows: ALL },
  nova: { name: '폭발', desc: '몸 주위를 한꺼번에 날린다', word: '폭쇄', rangeLabel: '범위', damage: 122, hits: 1, range: 0, radius: 3.3, cast: .34, active: .08, recover: .2, cd: 8, speed: 0, delay: 0, stun: .35, knock: 14, energy: 22, vows: ALL },
  meteor: { name: '낙하', desc: '고른 자리에 거대한 것이 떨어진다', word: '천락', rangeLabel: '사거리·범위', damage: 165, hits: 1, range: 9.5, radius: 2.2, cast: .28, active: 0, recover: .15, cd: 9, speed: 0, delay: .7, stun: .6, knock: 5, energy: 26, vows: ALL },
  beam: { name: '광선', desc: '기를 모아 일직선을 꿰뚫는다', word: '멸광', rangeLabel: '사거리·굵기', damage: 205, hits: 7, range: 13, radius: .72, cast: .58, active: .7, recover: .25, cd: 11, speed: 0, delay: 0, stun: .14, knock: 9, energy: 32, vows: ALL },
  field: { name: '영역', desc: '바닥을 자기 땅으로 만든다', word: '결계', rangeLabel: '사거리·범위', damage: 170, hits: 9, range: 8, radius: 2.5, cast: .24, active: 0, recover: .1, cd: 11, speed: 0, delay: 3.6, stun: 0, knock: 0, energy: 26, vows: ALL },
  counter: { name: '받아치기', desc: '자세를 잡고, 맞는 순간 되돌려준다', word: '반월', rangeLabel: '반격 거리', damage: 138, hits: 1, range: 6, radius: 0, cast: .04, active: .7, recover: .2, cd: 10, speed: 0, delay: 0, stun: .7, knock: 11, energy: 18, vows: ['blood', 'desperate', 'whiff', 'once', 'shout', 'exhaust'] },
  boost: { name: '강화', desc: '잠시 더 빠르고 강해진다', word: '개방', rangeLabel: '지속 시간', damage: .22, hits: 1, range: 5, radius: 0, cast: .26, active: 0, recover: .05, cd: 15, speed: 0, delay: 0, stun: 0, knock: 0, energy: 24, vows: ['blood', 'desperate', 'once', 'charge', 'shout', 'exhaust'] },
}
export const FORM_LIST = Object.keys(FORMS) as Form[]

export const VOWS: Record<Vow, { name: string; desc: string; gain: number }> = {
  blood: { name: '피의 대가', desc: '쓸 때마다 최대 체력의 4.5%를 잃는다', gain: .25 },
  desperate: { name: '배수진', desc: '체력이 절반 이하일 때만 쓸 수 있다', gain: .45 },
  whiff: { name: '빈틈', desc: '맞히지 못하면 0.8초간 굳는다', gain: .22 },
  once: { name: '일생일대', desc: '한 경기에 한 번만 쓸 수 있다', gain: 1.4 },
  charge: { name: '기 모으기', desc: '시전 시간이 0.4초 길어진다', gain: .45 },
  close: { name: '지근거리', desc: '사거리와 범위가 40% 줄어든다', gain: .3 },
  shout: { name: '기술명 외치기', desc: '이름을 크게 외쳐 상대에게 0.2초 먼저 들킨다', gain: .16 },
  exhaust: { name: '탈진', desc: '쓴 뒤 3초간 이동 속도가 35% 느려진다', gain: .2 },
}
export const VOW_LIST = Object.keys(VOWS) as Vow[]

export const FEATURES: Record<Feature, { name: string; gain: string; loss: string }> = {
  horns: { name: '뿔', gain: '돌진 피해 +25%', loss: '모든 기술 시전 +8%' },
  wings: { name: '날개', gain: '회피 거리 +40%', loss: '최대 체력 -6%' },
  armor: { name: '갑주', gain: '받는 피해 -11%', loss: '이동 속도 -9%' },
  tail: { name: '꼬리', gain: '경직과 밀려남 -30%', loss: '회피 대기 +20%' },
  eye: { name: '이마의 눈', gain: '기술 사거리 +15%', loss: '기본 공격 피해 -20%' },
  fist: { name: '거대한 주먹', gain: '기본 공격 +30%, 난타 +15%', loss: '기본 공격 속도 -18%' },
  cape: { name: '망토', gain: '탄과 광선 피해 -22%', loss: '근접 피해 +9%' },
  scars: { name: '흉터', gain: '다칠수록 강해진다 (최대 +28%)', loss: '최대 체력 -8%' },
}
export const FEATURE_LIST = Object.keys(FEATURES) as Feature[]

export const BODY: Record<BodyKey, { name: string; low: string; high: string }> = {
  height: { name: '키', low: '작다', high: '크다' },
  bulk: { name: '덩치', low: '날씬', high: '거구' },
  arm: { name: '팔', low: '짧다', high: '길다' },
  leg: { name: '다리', low: '짧다', high: '길다' },
  head: { name: '머리', low: '작다', high: '크다' },
}
export const BODY_LIST = Object.keys(BODY) as BodyKey[]

export const TRAIN: Record<TrainKey, { name: string; desc: string }> = {
  hp: { name: '체력', desc: '최대 체력 +7%씩' },
  str: { name: '완력', desc: '기본 공격 피해 +8%씩' },
  ki: { name: '기공', desc: '모든 기술의 위력 +5%씩' },
}
export const TRAIN_LIST = Object.keys(TRAIN) as TrainKey[]
export const SLOTS = ['Q', 'W', 'E', 'R']
