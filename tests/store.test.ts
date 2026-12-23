import { expect, it } from 'vitest'
import { parseSave } from '../src/store'

it.each([null, '', '{깨짐', 'null', '[]', '{"chars":5}', '{"chars":[null]}'])('%s 를 읽어도 캐릭터가 하나는 있다', t => {
  const s = parseSave(t)
  expect(s.chars.length).toBeGreaterThan(0)
  expect(s.chars.some(c => c.id === s.selected)).toBe(true)
})
it('같은 id 가 겹치면 나눈다', () => {
  const s = parseSave('{"chars":[{"id":"a"},{"id":"a"},{"id":"a"}]}')
  expect(new Set(s.chars.map(c => c.id)).size).toBe(3)
})
