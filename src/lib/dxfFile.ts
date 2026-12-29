// The parts of a DXF file round its drawing, in two versions of the format. R12 is the most widely readable, but has no
// curves other than arcs. R2000 holds splines and is still old enough for nearly everything to read, and AutoCAD opens it only when
// each object has a handle, an owner and its class names, and every table is there, even if empty.
export type Layer = [name: string, colour: number] // AutoCAD colour numbers
export type Pair = (code: number, value: string | number) => void
export type Sheet = { width: string | number; height: string | number; inches: boolean }

const extents = (pair: Pair, { width, height, inches }: Sheet) => {
  pair(9, '$INSUNITS'); pair(70, inches ? 1 : 4)
  pair(9, '$MEASUREMENT'); pair(70, inches ? 0 : 1)
  pair(9, '$EXTMIN'); pair(10, 0); pair(20, 0); pair(30, 0)
  pair(9, '$EXTMAX'); pair(10, width); pair(20, height); pair(30, 0)
}

export function startR12(pair: Pair, layers: Layer[], sheet: Sheet): void {
  pair(0, 'SECTION'); pair(2, 'HEADER')
  pair(9, '$ACADVER'); pair(1, 'AC1009')
  extents(pair, sheet)
  pair(0, 'ENDSEC')
  pair(0, 'SECTION'); pair(2, 'TABLES')
  pair(0, 'TABLE'); pair(2, 'LAYER'); pair(70, layers.length)
  for (const [name, colour] of layers) { pair(0, 'LAYER'); pair(2, name); pair(70, 0); pair(62, colour); pair(6, 'CONTINUOUS') }
  pair(0, 'ENDTAB'); pair(0, 'ENDSEC')
}

// Handles, in hexadecimal. The ones other objects point to have fixed places; the rest are given out from FIRST_FREE.
const ROOT = 'C', GROUPS = 'D', PLOT_STYLES = 'E', NORMAL_STYLE = 'F'
const PAPER_SPACE = '1E'
export const MODEL_SPACE = '1F' // owns everything drawn
const FIRST_FREE = 0x30
const NEXT_HANDLE = 'FFFFFF' // where a program carries on numbering: above any handle here, even with every node drawn

export function handles(): () => string {
  let next = FIRST_FREE
  return () => (next++).toString(16).toUpperCase()
}

export function startR2000(pair: Pair, layers: Layer[], sheet: Sheet, handle: () => string): void {
  pair(0, 'SECTION'); pair(2, 'HEADER')
  pair(9, '$ACADVER'); pair(1, 'AC1015')
  pair(9, '$HANDSEED'); pair(5, NEXT_HANDLE)
  extents(pair, sheet)
  pair(0, 'ENDSEC')

  pair(0, 'SECTION'); pair(2, 'CLASSES')
  for (const [name, cpp] of [['ACDBDICTIONARYWDFLT', 'AcDbDictionaryWithDefault'], ['ACDBPLACEHOLDER', 'AcDbPlaceHolder']]) {
    pair(0, 'CLASS'); pair(1, name); pair(2, cpp); pair(3, 'ObjectDBX Classes'); pair(90, 0); pair(280, 0); pair(281, 0)
  }
  pair(0, 'ENDSEC')

  pair(0, 'SECTION'); pair(2, 'TABLES')
  const table = (name: string, own: string, records: [className: string, recordName: string, write?: () => void, itsHandle?: string][]) => {
    pair(0, 'TABLE'); pair(2, name); pair(5, own); pair(330, 0); pair(100, 'AcDbSymbolTable'); pair(70, records.length)
    if (name === 'DIMSTYLE') pair(100, 'AcDbDimStyleTable')
    for (const [className, recordName, write, itsHandle] of records) {
      pair(0, name); pair(name === 'DIMSTYLE' ? 105 : 5, itsHandle ?? handle()); pair(330, own)
      pair(100, 'AcDbSymbolTableRecord'); pair(100, className); pair(2, recordName)
      if (name !== 'BLOCK_RECORD') pair(70, 0)
      write?.()
    }
    pair(0, 'ENDTAB')
  }
  // The view it opens with: the whole sheet, with a little room round it.
  const w = Number(sheet.width), h = Number(sheet.height)
  table('VPORT', '8', [['AcDbViewportTableRecord', '*Active', () => {
    pair(10, 0); pair(20, 0); pair(11, 1); pair(21, 1); pair(12, w / 2); pair(22, h / 2)
    pair(16, 0); pair(26, 0); pair(36, 1); pair(17, 0); pair(27, 0); pair(37, 0)
    pair(40, Math.max(w, h) * 1.1); pair(41, 1.5); pair(42, 50)
  }]])
  table('LTYPE', '2', ['ByBlock', 'ByLayer', 'Continuous'].map(name => ['AcDbLinetypeTableRecord', name, () => { pair(3, ''); pair(72, 65); pair(73, 0); pair(40, 0) }]))
  // Layer 0 has to be there. AutoCAD refuses a layer without a plot style (390).
  table('LAYER', '1', ([['0', 7], ...layers] as Layer[]).map(([name, colour]) => ['AcDbLayerTableRecord', name, () => { pair(62, colour); pair(6, 'Continuous'); pair(370, -3); pair(390, NORMAL_STYLE) }]))
  table('STYLE', '5', [['AcDbTextStyleTableRecord', 'Standard', () => { pair(40, 0); pair(41, 1); pair(50, 0); pair(71, 0); pair(42, 2.5); pair(3, 'txt'); pair(4, '') }]])
  table('VIEW', '7', [])
  table('UCS', '6', [])
  table('APPID', '3', [['AcDbRegAppTableRecord', 'ACAD']])
  table('DIMSTYLE', '4', [['AcDbDimStyleTableRecord', 'Standard']])
  table('BLOCK_RECORD', '9', [['AcDbBlockTableRecord', '*Model_Space', undefined, MODEL_SPACE], ['AcDbBlockTableRecord', '*Paper_Space', undefined, PAPER_SPACE]])
  pair(0, 'ENDSEC')

  pair(0, 'SECTION'); pair(2, 'BLOCKS')
  for (const [name, owner] of [['*Model_Space', MODEL_SPACE], ['*Paper_Space', PAPER_SPACE]]) {
    pair(0, 'BLOCK'); pair(5, handle()); pair(330, owner); pair(100, 'AcDbEntity'); pair(8, 0); pair(100, 'AcDbBlockBegin')
    pair(2, name); pair(70, 0); pair(10, 0); pair(20, 0); pair(30, 0); pair(3, name); pair(1, '')
    pair(0, 'ENDBLK'); pair(5, handle()); pair(330, owner); pair(100, 'AcDbEntity'); pair(8, 0); pair(100, 'AcDbBlockEnd')
  }
  pair(0, 'ENDSEC')
}

// What follows the drawing: the dictionaries an R2000 file has to have, with the one plot style its layers use.
export function endR2000(pair: Pair): void {
  pair(0, 'SECTION'); pair(2, 'OBJECTS')
  pair(0, 'DICTIONARY'); pair(5, ROOT); pair(330, 0); pair(100, 'AcDbDictionary'); pair(281, 1)
  pair(3, 'ACAD_GROUP'); pair(350, GROUPS); pair(3, 'ACAD_PLOTSTYLENAME'); pair(350, PLOT_STYLES)
  pair(0, 'DICTIONARY'); pair(5, GROUPS); pair(330, ROOT); pair(100, 'AcDbDictionary'); pair(281, 1)
  pair(0, 'ACDBDICTIONARYWDFLT'); pair(5, PLOT_STYLES); pair(330, ROOT); pair(100, 'AcDbDictionary'); pair(281, 1)
  pair(3, 'Normal'); pair(350, NORMAL_STYLE); pair(100, 'AcDbDictionaryWithDefault'); pair(340, NORMAL_STYLE)
  pair(0, 'ACDBPLACEHOLDER'); pair(5, NORMAL_STYLE); pair(330, PLOT_STYLES)
  pair(0, 'ENDSEC')
}
