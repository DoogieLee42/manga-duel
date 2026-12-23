export interface V2 { x: number; z: number }

export type Element = 'fire' | 'steel' | 'ice' | 'wind' | 'thunder' | 'shadow'
export type Form = 'barrage' | 'strike' | 'dash' | 'projectile' | 'nova' | 'meteor' | 'beam' | 'field' | 'counter' | 'boost'
export type Vow = 'blood' | 'desperate' | 'whiff' | 'once' | 'charge' | 'close' | 'shout' | 'exhaust'
export type Feature = 'horns' | 'wings' | 'armor' | 'tail' | 'eye' | 'fist' | 'cape' | 'scars'
export type BodyKey = 'height' | 'bulk' | 'arm' | 'leg' | 'head'
export type TrainKey = 'hp' | 'str' | 'ki'
export type Hair = 'spiky' | 'long' | 'knot' | 'puff' | 'crest' | 'bald'
export type Eyes = 'sharp' | 'round' | 'calm' | 'wild'
export type Outfit = 'gi' | 'coat' | 'vest'
export type Rank = 0 | 1 | 2 | 3 | 4

export interface SkillSpec {
  name: string
  form: Form
  element: Element
  power: number
  range: number
  speed: number
  vows: Vow[]
}

export interface CharacterSpec {
  id: string
  name: string
  epithet: string
  rank: Rank
  body: Record<BodyKey, number>
  features: Feature[]
  train: Record<TrainKey, number>
  look: { hair: Hair; eyes: Eyes; outfit: Outfit; skin: string; hairColor: string; main: string; accent: string }
  skills: [SkillSpec, SkillSpec, SkillSpec, SkillSpec]
}

export interface Stats {
  maxHp: number
  radius: number
  move: number
  taken: number
  meleeTaken: number
  projTaken: number
  atkDmg: number
  atkRange: number
  atkPeriod: number
  dodgeDist: number
  dodgeCd: number
  stunTaken: number
  knockTaken: number
  regen: number
  skillPower: number
  dashPower: number
  barragePower: number
  skillRange: number
  castTime: number
  rage: number
}

export interface Skill {
  spec: SkillSpec
  slot: number
  ult: boolean
  damage: number
  hits: number
  range: number
  radius: number
  cast: number
  active: number
  recover: number
  cooldown: number
  energy: number
  speed: number
  delay: number
  stun: number
  knock: number
  hpCost: number
}

export interface Compiled { spec: CharacterSpec; stats: Stats; skills: [Skill, Skill, Skill, Skill] }
