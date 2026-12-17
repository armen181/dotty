/** 12 crayons. `hex`/`rgb` is what the child sees, `tile` is what the black-only printer prints. */
export type Ink = {
  id: number;
  key: string;
  hex: string;
  rgb: readonly [number, number, number];
  tile: readonly string[];
};

const ink = (id: number, key: string, hex: string, tile: string[]): Ink => ({
  id,
  key,
  hex,
  tile,
  rgb: [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)],
});

/** '#' = burnt (black) dot, '.' = paper. Tiles repeat. All rows of one tile have equal length. */
export const INKS: readonly Ink[] = [
  ink(1, "black", "#2B2440", ["#"]),
  ink(2, "red", "#FF3B4E", ["##....", ".##...", "..##..", "...##.", "....##", "#....#"]),
  ink(3, "orange", "#FF8A1F", ["##......", "##......", "........", "........", "....##..", "....##..", "........", "........"]),
  ink(4, "yellow", "#FFD21F", ["#.......", "........", "........", "........", "....#...", "........", "........", "........"]),
  ink(5, "green", "#2FBF4A", ["#...", "#...", "#...", "....", "..#.", "..#.", "..#.", "...."]),
  ink(6, "teal", "#17C3B2", ["..##....", ".#..#...", "#....#..", "......##", "........", "........"]),
  ink(7, "blue", "#2E7BFF", ["#", "#", ".", ".", "."]),
  ink(8, "purple", "#9B4DFF", ["#......#", ".#....#.", "..#..#..", "...##...", "...##...", "..#..#..", ".#....#.", "#......#"]),
  ink(9, "pink", "#FF6FB5", ["..........", ".##.##....", "#######...", "#######...", ".#####....", "..###.....", "...#......", "..........", ".........."]),
  ink(10, "brown", "#9A5B2E", ["########", "#.......", "#.......", "#.......", "########", "....#...", "....#...", "....#..."]),
  ink(11, "peach", "#FFC59E", ["#...", "....", "..#.", "...."]),
  ink(12, "grey", "#9AA3B2", ["##..", "##..", "..##", "..##"]),
];

export const INK_BY_ID = new Map(INKS.map((i) => [i.id, i]));
