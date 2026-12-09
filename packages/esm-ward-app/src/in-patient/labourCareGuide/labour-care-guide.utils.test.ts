import {
  alignPreBaseTimeEntriesToTimeline,
  DESCENT_STATION_FRACTION_OPTIONS,
  isAdmittedAtSecondStage,
  mapFetalStationToDescentOfHead,
  parseCervicalDilationValue,
  parseDescentOfHeadValue,
  shouldExcludeFromLabourProgressCervixHistory,
} from './labour-care-guide.utils';
import { DESCENT_OF_HEAD_OPTIONS } from './types';
import { LCG_LABOUR_ADMISSION_FOLLOW_UP_CONCEPTS } from './constants/labour-admission-follow-up.constants';

describe('Labour Care Guide descent and second-stage admission helpers', () => {
  it('exposes descent dropdown options 0/5 through 5/5', () => {
    const labels = DESCENT_OF_HEAD_OPTIONS.filter((option) => option.conceptUuid).map((option) => option.text);
    expect(labels).toEqual([...DESCENT_STATION_FRACTION_OPTIONS]);
    expect(labels).toEqual(['0/5', '1/5', '2/5', '3/5', '4/5', '5/5']);
  });

  it('parses descent station fractions and numeric stations', () => {
    expect(parseDescentOfHeadValue('0/5')).toBe(0);
    expect(parseDescentOfHeadValue('3/5')).toBe(3);
    expect(parseDescentOfHeadValue('5')).toBe(5);
    expect(parseDescentOfHeadValue('')).toBeNull();
  });

  it('maps DVE fetal station onto descent-of-head fifths', () => {
    expect(mapFetalStationToDescentOfHead(-5)).toBe(0);
    expect(mapFetalStationToDescentOfHead(-2)).toBe(3);
    expect(mapFetalStationToDescentOfHead(0)).toBe(5);
    expect(mapFetalStationToDescentOfHead(2)).toBe(5);
    expect(mapFetalStationToDescentOfHead('')).toBeNull();
  });

  it('keeps labour admission follow-up encounters in labour-progress history', () => {
    const followUpEncounter = {
      obs: [
        {
          concept: { uuid: LCG_LABOUR_ADMISSION_FOLLOW_UP_CONCEPTS.caput },
          value: '1362AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
        },
        {
          concept: { uuid: LCG_LABOUR_ADMISSION_FOLLOW_UP_CONCEPTS.cervicalDilatation },
          value: 6,
        },
      ],
    };
    expect(shouldExcludeFromLabourProgressCervixHistory(followUpEncounter)).toBe(false);
  });

  it('treats admission cervical dilatation of 10 cm as second stage', () => {
    expect(isAdmittedAtSecondStage(10)).toBe(true);
    expect(isAdmittedAtSecondStage('10')).toBe(true);
    expect(isAdmittedAtSecondStage(9)).toBe(false);
    expect(isAdmittedAtSecondStage('')).toBe(false);
    expect(isAdmittedAtSecondStage(null)).toBe(false);
  });

  it('parses cervical dilatation values used for stage routing', () => {
    expect(parseCervicalDilationValue('10')).toBe(10);
    expect(parseCervicalDilationValue('10 cm')).toBe(10);
    expect(parseCervicalDilationValue('')).toBeNull();
  });

  it('spreads pre-base-time follow-up points across the LCG timeline ending at baseTime', () => {
    const entries = [
      { time: '08:00', encounterDatetime: '2026-11-25T08:00:00.000Z', cervicalDilation: 5 },
      { time: '09:00', encounterDatetime: '2026-11-25T09:00:00.000Z', cervicalDilation: 6 },
      { time: '11:00', encounterDatetime: '2026-11-25T11:00:00.000Z', cervicalDilation: 7 },
    ];

    const aligned = alignPreBaseTimeEntriesToTimeline(entries, '10:00', 60);
    expect(aligned.map((entry) => entry.time)).toEqual(['09:00', '10:00', '11:00']);
    expect(aligned.map((entry) => entry.cervicalDilation)).toEqual([5, 6, 7]);
  });
});
