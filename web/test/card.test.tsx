import { render, screen } from '@testing-library/react'
import { describe, it, expect } from 'vitest'
import { Card } from '../src/components/Card'

describe('Card', () => {
  it('shows title, a PR link, and a live link when server is up', () => {
    render(<Card item={{ id:'1', title:'My item', stage:'pr_out',
      badges:['in_progress','deployed','pr_out'], attention:['checks_failing'],
      pr:{ number:150, url:'https://gh/pr/150', title:'My item', isDraft:false,
        reviewDecision:'', checks:'failing', headRefName:'b', mine:true, reviewRequestedFromMe:false, state:'OPEN', linkedIssues:[] },
      deployment:{ dir:'d', branch:'b', port:9000, db:'x', dbExists:true, serverUp:true,
        url:'http://localhost:9001' }, sessions:[] }} />)
    expect(screen.getByText('My item')).toBeTruthy()
    expect(screen.getByText('PR #150')).toBeTruthy()
    expect(screen.getByText('▶ open')).toBeTruthy()
  })
})
