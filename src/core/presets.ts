import type { CharacterSpec, Element, Form, SkillSpec, Vow } from './types'

const k = (name: string, form: Form, element: Element, power: number, range: number, speed: number, vows: Vow[] = []): SkillSpec =>
  ({ name, form, element, power, range, speed, vows })

/** 첫 상대들. 플레이어와 똑같은 제작 규칙과 포인트로 만들었다. */
export const RIVALS: CharacterSpec[] = [
  {
    id: 'rival-1', name: '도토리', epithet: '골목대장', rank: 0,
    body: { height: -.8, bulk: -.3, arm: -.2, leg: .5, head: .9 }, features: ['horns'], train: { hp: 2, str: 2, ki: 1 },
    look: { hair: 'puff', eyes: 'round', outfit: 'vest', skin: '#f0b98a', hairColor: '#7a4a2b', main: '#2f8f63', accent: '#f2a51d' },
    skills: [k('박치기', 'dash', 'wind', 2, 1, 1), k('흙먼지난무', 'barrage', 'wind', 1, 1, 0), k('회오리폭쇄', 'nova', 'wind', 1, 1, 0), k('골목대장포', 'projectile', 'wind', 2, 1, 0, ['whiff'])],
  },
  {
    id: 'rival-2', name: '설하랑', epithet: '웃지 않는 서리', rank: 1,
    body: { height: .3, bulk: -.7, arm: .2, leg: .6, head: .3 }, features: ['cape'], train: { hp: 1, str: 0, ki: 3 },
    look: { hair: 'long', eyes: 'calm', outfit: 'coat', skin: '#ffd9b8', hairColor: '#f4f4f8', main: '#2458b8', accent: '#f0f0f4' },
    skills: [k('서리포', 'projectile', 'ice', 2, 2, 2), k('설원결계', 'field', 'ice', 1, 2, 0), k('한월반월', 'counter', 'ice', 1, 1, 0), k('빙결멸광', 'beam', 'ice', 4, 1, 1, ['charge'])],
  },
  {
    id: 'rival-3', name: '마태산', epithet: '걸어 다니는 성벽', rank: 2,
    body: { height: .9, bulk: 1, arm: .4, leg: -.5, head: -.4 }, features: ['armor', 'fist'], train: { hp: 4, str: 4, ki: 2 },
    look: { hair: 'bald', eyes: 'wild', outfit: 'vest', skin: '#c98a5b', hairColor: '#1c1a26', main: '#23212f', accent: '#d8382b' },
    skills: [k('파성강권', 'strike', 'steel', 3, 2, 1), k('흑철폭쇄', 'nova', 'steel', 2, 3, 0), k('강체돌파', 'dash', 'steel', 1, 3, 1), k('철산천락', 'meteor', 'steel', 5, 1, 0, ['shout'])],
  },
  {
    id: 'rival-4', name: '흑사월', epithet: '밤을 삼킨', rank: 3,
    body: { height: .1, bulk: -.3, arm: .7, leg: .5, head: 0 }, features: ['scars', 'wings'], train: { hp: 4, str: 5, ki: 4 },
    look: { hair: 'crest', eyes: 'sharp', outfit: 'coat', skin: '#c3b7e6', hairColor: '#d8382b', main: '#23212f', accent: '#6b3fb0' },
    skills: [k('심연돌파', 'dash', 'shadow', 3, 2, 3), k('암야난무', 'barrage', 'shadow', 4, 1, 2, ['exhaust']), k('흑월개방', 'boost', 'shadow', 2, 2, 1), k('나락폭쇄', 'nova', 'shadow', 4, 3, 1, ['blood', 'desperate'])],
  },
  {
    id: 'rival-5', name: '황보범', epithet: '하늘을 때린', rank: 4,
    body: { height: .6, bulk: .4, arm: .3, leg: .2, head: .4 }, features: ['horns', 'eye', 'tail'], train: { hp: 5, str: 4, ki: 6 },
    look: { hair: 'spiky', eyes: 'wild', outfit: 'gi', skin: '#8a5636', hairColor: '#f3c321', main: '#f0f0f4', accent: '#d8382b' },
    skills: [k('벽력포', 'projectile', 'thunder', 3, 3, 3), k('뇌명돌파', 'dash', 'thunder', 4, 2, 2), k('낙뢰천락', 'meteor', 'thunder', 3, 3, 2), k('천벌멸광', 'beam', 'thunder', 5, 3, 2, ['once'])],
  },
]
