import { Creature } from "../creature";
import { Engine } from "../engine";
import { Segment } from "../segment";

export class CreatureGenerator{
    constructor(private engine : Engine){

    }

    create(){
        const creature = this.engine.addCreature(new Creature(this.engine));

        const N = 8;
        const baseR = 0.4;
        const spacing = baseR * 1.6;
        const palette = [
        0x4ecdc4, 0x45b7aa, 0x3ca190, 0x338b76, 0x2a755c, 0x215f42, 0x184928, 0x10330e,
        ];

        let prev: Segment | null = null;
        for (let i = 0; i < N; i++) {
        const r = baseR * (1 - i * 0.04); // taper slightly
        const seg = this.engine.add(
            new Segment(this.engine, {
            x: -i * spacing,
            y: 0,
            shape: { type: 'circle', radius: r },
            color: palette[i % palette.length],
            density: i == 0 ? 1 : 1,
            }),
        );
        creature.addSegment(seg);

        if (prev) {
            // anchor at the edge of each circle, toward each other
            creature.connect(prev, seg, { x: -baseR * 0.8, y: 0 }, { x: baseR * 0.8, y: 0 });
        }
        prev = seg;
        }
    }
}

