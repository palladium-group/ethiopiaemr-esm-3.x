import {
  collectCervicalDilatationSources,
  getLatestCervicalDilatationForLcgGate,
  meetsLcgCervicalDilatationThreshold,
} from './labour-admission-follow-up.resource';
import { LCG_LABOUR_ADMISSION_FOLLOW_UP_CONCEPTS } from '../constants/labour-admission-follow-up.constants';

describe('Labour Admission follow-up LCG gate', () => {
  it('requires cervical dilatation of 5 cm or above', () => {
    expect(meetsLcgCervicalDilatationThreshold(4)).toBe(false);
    expect(meetsLcgCervicalDilatationThreshold(4.9)).toBe(false);
    expect(meetsLcgCervicalDilatationThreshold(5)).toBe(true);
    expect(meetsLcgCervicalDilatationThreshold(10)).toBe(true);
    expect(meetsLcgCervicalDilatationThreshold('')).toBe(false);
    expect(meetsLcgCervicalDilatationThreshold(null)).toBe(false);
  });

  it('uses the latest cervical dilatation from maternity or follow-up encounters', () => {
    const maternityEncounter = {
      encounterDatetime: '2026-11-25T08:00:00.000Z',
      obs: [
        {
          concept: { uuid: LCG_LABOUR_ADMISSION_FOLLOW_UP_CONCEPTS.cervicalDilatation, display: 'Cervix' },
          value: 3,
          uuid: 'obs-1',
          obsDatetime: '2026-11-25T08:00:00.000Z',
        },
      ],
    };

    const followUpEncounters = [
      {
        uuid: 'enc-2',
        encounterDatetime: '2026-11-25T10:00:00.000Z',
        encounterType: { uuid: 'type', display: 'LCG' },
        patient: { uuid: 'patient' },
        obs: [
          {
            concept: { uuid: LCG_LABOUR_ADMISSION_FOLLOW_UP_CONCEPTS.cervicalDilatation, display: 'Cervix' },
            value: 6,
            uuid: 'obs-2',
            obsDatetime: '2026-11-25T10:00:00.000Z',
          },
          {
            concept: { uuid: LCG_LABOUR_ADMISSION_FOLLOW_UP_CONCEPTS.caput, display: 'Caput' },
            value: '1362AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
            uuid: 'obs-3',
            obsDatetime: '2026-11-25T10:00:00.000Z',
          },
        ],
      },
    ];

    const sources = collectCervicalDilatationSources(maternityEncounter, followUpEncounters);
    expect(sources[0]).toMatchObject({ value: 6, source: 'labour-admission-follow-up' });
    expect(getLatestCervicalDilatationForLcgGate(maternityEncounter, followUpEncounters)?.value).toBe(6);
    expect(meetsLcgCervicalDilatationThreshold(sources[0].value)).toBe(true);
  });

  it('uses the canonical LCG baby caput concept for follow-up saves', () => {
    expect(LCG_LABOUR_ADMISSION_FOLLOW_UP_CONCEPTS.caput).toBe('4e54e9bf-9a1a-4dfd-a4a1-b727860f1c4a');
    expect(LCG_LABOUR_ADMISSION_FOLLOW_UP_CONCEPTS.moulding).toBe('166527AAAAAAAAAAAAAAAAAAAAAAAAAAAAAA');
  });

  it('includes shared risk-factor concepts on the follow-up encounter', () => {
    expect(LCG_LABOUR_ADMISSION_FOLLOW_UP_CONCEPTS.riskFactor).toBe('165430AAAAAAAAAAAAAAAAAAAAAAAAAAAAAA');
    expect(LCG_LABOUR_ADMISSION_FOLLOW_UP_CONCEPTS.riskFactorOtherText).toBe('163761AAAAAAAAAAAAAAAAAAAAAAAAAAAAAA');
  });
});
