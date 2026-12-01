import type { Prop } from "./types.ts";
/** Original SVG symbols, sized in map units. No downloaded map artwork. */
export function propSymbol(p: Prop, ink: string, floor: string): string {
  const common = `stroke="${ink}" stroke-width=".065" stroke-linecap="round" stroke-linejoin="round"`;
  const paths: Record<string, string> = {
    column: `<circle r=".37" fill="${floor}"/><circle r=".24" fill="none"/><path d="M-.12-.3Q.2-.23 .29 .07" fill="none" opacity=".5"/>`,
    altar: `<rect x="-.43" y="-.43" width="${p.w - 0.14}" height="${p.h - 0.14}" rx=".06"/><rect x="-.33" y="-.33" width="${p.w - 0.34}" height="${p.h - 0.34}"/><path d="M${(p.w - 1) / 2} ${(p.h - 1) / 2 - 0.24}v.48M${(p.w - 1) / 2 - 0.24} ${(p.h - 1) / 2}h.48"/>`,
    statue:
      '<rect x="-.4" y="-.4" width=".8" height=".8"/><circle r=".27"/><path d="M-.18 .15L0-.2 .18 .15Z"/>',
    chest:
      '<rect x="-.41" y="-.3" width=".82" height=".6" rx=".06"/><path d="M-.4-.08H.4M-.25-.3V.3M.25-.3V.3"/><rect x="-.07" y="-.14" width=".14" height=".2"/>',
    sarcophagus: `<path d="M-.32-.4H${p.w - 1 + 0.32}L${p.w - 1 + 0.42}-.2V${p.h - 1 + 0.3}L${p.w - 1 + 0.25} ${p.h - 1 + 0.42}H-.25L-.42 ${p.h - 1 + 0.3}V-.2Z"/><path d="M${(p.w - 1) / 2}-.18V${p.h - 1 + 0.2}M${(p.w - 1) / 2 - 0.18} .05H${(p.w - 1) / 2 + 0.18}"/>`,
    table: `<rect x="-.4" y="-.33" width="${p.w - 0.2}" height="${p.h - 0.34}" rx=".06"/><path d="M-.25-.33V${p.h - 1 + 0.33}M${p.w - 1 + 0.25}-.33V${p.h - 1 + 0.33}"/><circle cx=".25" cy="0" r=".14"/>`,
    bed: '<rect x="-.42" y="-.36" width="1.84" height=".72"/><rect x="-.32" y="-.26" width=".45" height=".52" rx=".08"/><path d="M.3-.36V.36M.4-.28L1.3 .25"/>',
    well: '<circle r=".44"/><circle r=".28"/><path d="M-.45 0H-.28M.28 0H.45M0-.45V-.28M0 .28V.45"/>',
    rubble:
      '<path d="M-.4-.12L-.24-.35-.02-.18-.12 .04ZM.06-.26L.28-.32.4-.05.15 .04ZM-.22 .15L-.05 .05.16 .22.02 .4ZM.24 .12L.4 .21.3 .35Z"/>',
    urn: '<ellipse cy=".06" rx=".25" ry=".31"/><ellipse cy="-.2" rx=".18" ry=".08"/><path d="M-.25-.04Q-.43-.14-.3 .15M.25-.04Q.43-.14.3 .15" fill="none"/>',
    bookshelf:
      '<rect x="-.43" y="-.32" width="1.86" height=".64"/><path d="M-.25-.25V.25M-.09-.25V.25M.1-.25L.2 .25M.35-.25V.25M.56-.25V.25M.8-.25V.25M1-.25L1.1 .25M1.27-.25V.25"/>',
    trap: '<rect x="-.4" y="-.4" width=".8" height=".8" stroke-dasharray=".1 .1"/><path d="M-.2 .15L0-.2 .2 .15ZM0-.1V.02M0 .08V.1"/>',
    key: '<circle cx="-.17" cy="-.13" r=".17" fill="none"/><path d="M-.05 0L.35 .4M.15 .2L.3 .05M.26 .31L.4 .17" fill="none" stroke-width=".1"/>',
    "stairs-up":
      '<path d="M-.46-.42H.46M-.4-.2H.4M-.32 .02H.32M-.24 .24H.24M-.15 .45H.15M-.5-.5V.5M.5-.5V.5" fill="none"/>',
    "stairs-down":
      '<path d="M-.16-.42H.16M-.25-.2H.25M-.33 .02H.33M-.4 .24H.4M-.47 .45H.47M-.5-.5V.5M.5-.5V.5" fill="none"/>',
  };
  return `<g data-prop="${p.kind}" transform="translate(${p.x + 0.5} ${p.y + 0.5}) rotate(${p.rotation})" fill="${floor}" ${common}>${paths[p.kind] ?? ""}</g>`;
}
