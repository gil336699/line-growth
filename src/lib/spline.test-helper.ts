// A cubic B-spline read the way CAD does, from its knots and control points alone (de Boor's method), to check what is
// written without the code that writes it.
export function bSpline(knots: number[], controls: number[][]): (u: number) => number[] {
  const at = (u: number) => {
    let s = 3
    while (s < controls.length - 1 && u >= knots[s + 1]) s++
    const d = [0, 1, 2, 3].map(j => [...controls[s - 3 + j]])
    for (let r = 1; r <= 3; r++) for (let j = 3; j >= r; j--) {
      const a = (u - knots[s - 3 + j]) / (knots[s + 1 + j - r] - knots[s - 3 + j])
      d[j] = d[j].map((v, k) => (1 - a) * d[j - 1][k] + a * v)
    }
    return d[3]
  }
  return at
}
