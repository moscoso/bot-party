interface Pose {
    yaw:number;
    look:number;
    lean:number;
    shock:number;
    slump:number;
    blink:number;
    lift:number;
    nod:number;
    gesture?:{weight:number};
}

// A public accusation can draw a protest from either side. Never consult
// the role card. Let the hand arrive first, then the listener pull back.
export function challengePose<T extends Pose>(actors:T[],speaker:number,listener:number,seconds:number) {
    if (seconds<-.55 || seconds>2.25) return actors;
    const result = actors.slice();
    const pulse = (at:number,width:number) => Math.exp(-(((seconds-at)/width)**2));
    const gesture = actors[speaker].gesture;
    const target = actors[listener];
    const accent = pulse(.05,.34);
    const surprise = pulse(.48,.29);
    const protest = pulse(1.26,.53);
    const side = Math.sign(listener-speaker);
    result[speaker] = {
        ...actors[speaker],
        lean:actors[speaker].lean+.51*accent,
        nod:actors[speaker].nod+.13*accent,
        ...(gesture ? {gesture:{...gesture,weight:Math.max(gesture.weight,.94*accent)}} : {}),
    };
    result[listener] = {
        ...target,
        look:target.look+side*1.7*pulse(.92,.23),
        yaw:target.yaw+side*.49*pulse(1.12,.31),
        shock:Math.max(target.shock,.83*surprise),
        slump:Math.max(target.slump,.74*protest),
        blink:Math.max(target.blink,pulse(.23,.12)),
        lift:Math.max(target.lift,.39*protest),
        lean:target.lean-.48*surprise+.48*protest,
        nod:target.nod+.13*pulse(1.69,.22),
    };
    return result;
}
