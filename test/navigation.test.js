import {it, expect} from 'vitest'
import {navigatorPath, readRoute} from '../src/navigation.js'

it.each(['I0001', 'A/B', 'Київ~3', 'A !%20.'])(
  'round-trips custom ID %s in one segment',
  id => {
    const path = navigatorPath(id, {type: 'family', id: 'F1'})
    const parts = path.split('/')
    expect(parts).toHaveLength(4)
    expect(readRoute(parts[3])).toEqual({focus: id, type: 'family', id: 'F1'})
  }
)
it('does not use an unknown type or malformed ID from a link', () => {
  expect(readRoute('I1~unknown~X')).toEqual({focus: 'I1'})
  expect(readRoute('I1~person~!00!zz')).toEqual({})
})
