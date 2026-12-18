export function create(g: CanvasRenderingContext2D): {
  update?: (lat: number, lon: number, time: number, w: number, h: number) => void
  isDay?: () => boolean
  draw: (
    w: number,
    h: number,
    t: number,
    energy: number,
    soft: number,
    home: boolean,
    mode: number,
    light: boolean,
    time: number
  ) => void
}
