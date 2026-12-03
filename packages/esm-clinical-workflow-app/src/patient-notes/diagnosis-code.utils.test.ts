import { formatDiagnosisWithCode, getIcd11Code } from './diagnosis-code.utils';

const WHO = 'icd11-who-source';
const ESV = 'esv-source';

function mapping(source: string, code: string, mapType = 'SAME-AS') {
  return {
    conceptMapType: { display: mapType },
    conceptReferenceTerm: { code, conceptSource: { uuid: source } },
  };
}

describe('getIcd11Code', () => {
  it('returns the code mapped to the given source', () => {
    expect(getIcd11Code([mapping(ESV, 'XX'), mapping(WHO, '1A90')], WHO)).toBe('1A90');
  });

  it('prefers a SAME-AS mapping over a looser one', () => {
    expect(getIcd11Code([mapping(WHO, '1F4Z', 'NARROWER-THAN'), mapping(WHO, '1F40')], WHO)).toBe('1F40');
  });

  it('falls back to a non SAME-AS mapping in the source', () => {
    expect(getIcd11Code([mapping(WHO, '1F4Z', 'NARROWER-THAN')], WHO)).toBe('1F4Z');
  });

  it('returns undefined without a mapping in the source', () => {
    expect(getIcd11Code([mapping(ESV, '1A90')], WHO)).toBeUndefined();
    expect(getIcd11Code([], WHO)).toBeUndefined();
    expect(getIcd11Code(undefined, WHO)).toBeUndefined();
    expect(getIcd11Code([mapping(WHO, '1A90')], '')).toBeUndefined();
  });

  it('ignores blank codes', () => {
    expect(getIcd11Code([mapping(WHO, '  '), mapping(WHO, '1A91', 'BROADER-THAN')], WHO)).toBe('1A91');
  });
});

describe('formatDiagnosisWithCode', () => {
  it('puts the code before the name', () => {
    expect(formatDiagnosisWithCode('Chancroid', '1A90')).toBe('1A90 Chancroid');
  });

  it('shows the name alone without a code', () => {
    expect(formatDiagnosisWithCode('Chancroid')).toBe('Chancroid');
  });
});
