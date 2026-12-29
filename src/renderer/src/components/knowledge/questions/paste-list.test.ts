import { describe, expect, it } from 'vitest'
import { readPastedList, repeated } from './paste-list'

describe('a pasted list', () => {
  it('reads two columns of a spreadsheet, without their heading', () => {
    expect(
      readPastedList(
        'Question\tAnswer\r\nWhat is our notice period?\t60 days\r\nWho signs?\t"Meera, or\nArun"'
      )
    ).toEqual([
      { q: 'What is our notice period?', text: '60 days' },
      { q: 'Who signs?', text: 'Meera, or Arun' }
    ])
  })

  it('reads quoted cells with commas and quotes', () => {
    expect(
      readPastedList(
        'question,answer\n"Where, exactly, is it?","Pune, near ""the mill"""\n"Who?","Meera"'
      )
    ).toEqual([
      { q: 'Where, exactly, is it?', text: 'Pune, near "the mill"' },
      { q: 'Who?', text: 'Meera' }
    ])
  })

  it('reads Q and A lines, also with numbers and long answers', () => {
    expect(
      readPastedList(
        'Q1: What is the fee?\nA1: Two percent.\nPaid monthly.\n\nQuestion: Who pays?\nAnswer: The client'
      )
    ).toEqual([
      { q: 'What is the fee?', text: 'Two percent. Paid monthly.' },
      { q: 'Who pays?', text: 'The client' }
    ])
  })

  it('reads question and answer on one line or on two', () => {
    expect(
      readPastedList(
        '1. What is the fee? 2%\n2. Who pays?\nThe client\n- Office rent: 40,000 a month\nWhere is the lab?'
      )
    ).toEqual([
      { q: 'What is the fee?', text: '2%' },
      { q: 'Who pays?', text: 'The client' },
      { q: 'Office rent', text: '40,000 a month' },
      { q: 'Where is the lab?', text: '' }
    ])
  })

  it('reads lines without question marks', () => {
    expect(readPastedList('Office rent, 40,000 a month\nLab phone - 020 1234')).toEqual([
      { q: 'Office rent', text: '40,000 a month' },
      { q: 'Lab phone', text: '020 1234' }
    ])
  })

  it('is empty for nothing and says what comes twice', () => {
    expect(readPastedList(' \n\n')).toEqual([])
    expect(
      repeated([
        { q: 'Who pays?', text: 'a' },
        { q: 'who pays', text: 'b' },
        { q: 'Who?', text: '' }
      ])
    ).toEqual([false, true, false])
  })
})
