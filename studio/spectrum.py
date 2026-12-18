"""A match-point celebration. Both palms share the same contact plane."""
from math import pi
from mathutils import Vector


def prepare(rig, rivals, voters, low_five=False):
    claude, guesser = rivals["red"], rivals["blue"]
    clue, gemini = voters["blue"], voters["red"]
    for seat, x in zip((claude, guesser, clue, gemini), (-2.31, -.76, .76, 2.31)):
        seat.x = x
        seat.side = 1 if x < 0 else -1

    if low_five:
        clue.side = 1

    # The gold finish comes from the old claim rig. Keep its props off this game.
    for paddle in rivals["paddles"].values():
        for child in paddle.children_recursive:
            child.hide_render = True

    block = rig["block"]
    palette = [(1,.03,.02), (1,.28,.01), (1,.8,.03), (.04,.85,.23), (.03,.44,1), (.48,.09,1)]
    strips = []
    for i, color in enumerate(palette):
        neon = rig["surface"]("Spectrum",color,.12,2)
        strips.append(block((0,1.46,.5),(1,.09,.067),neon,.022))
        # Gemini's crown has a different outline from either GPT headset.
        block(((i-2.5)*.112,-.06,.46),(.084,.35,.31-.055*abs(i-2.5)),neon,.037,gemini.head)
    for x, color in ((-1.55, (.01,.35,1)), (1.55, (1,.03,.03))):
        block((x,-1,.018),(2.94,.06,.021),rig["surface"]("Team rail",color,.25,1.9),.009)

    def high_five(seat, side, rise, lift):
        _, shoulder, upper, elbow, lower, hand = next(arm for arm in seat.arms if arm[0] == side)
        # Keep the palms clear of the helmet and preserve their 24 cm combined half-width.
        half_width = .07 if low_five else .12
        goal = Vector((1.535-side*half_width,-.72,1.24+.12*lift))
        hand.location = hand.location.lerp(goal, rise)
        # Rotate local -Y fingers upright, then face the palms toward one another.
        hand.rotation_euler = (-pi/2*rise,0,side*pi/2*rise) if low_five else (-1.25*rise,0,0)
        elbow.location = (shoulder.location+hand.location)/2 + Vector((side*.14,0,-.18))
        rig["segment"](upper,shoulder.location,elbow.location)
        rig["segment"](lower,elbow.location,hand.location)

    def consolation(seat, side, amount):
        _, shoulder, upper, elbow, lower, hand = next(arm for arm in seat.arms if arm[0] == side)
        # One hand waits palm up at the edge of the seam. The other settles on it.
        hand.location = hand.location.lerp(Vector((-1.535,-.75,.32-side*.07)), amount)
        hand.rotation_euler = (0, pi*amount if side == 1 else 0, side*.32*amount)
        elbow.location = (shoulder.location+hand.location)/2 + Vector((-.1*side,0,-.14))
        rig["segment"](upper,shoulder.location,elbow.location)
        rig["segment"](lower,elbow.location,hand.location)

    def animate(cue):
        if low_five:
            consolation(claude,1,cue["offer"])
            consolation(guesser,-1,cue["accept"])

        high_five(clue,1,cue["clue"],cue["lift"])
        high_five(gemini,-1,cue["gemini"],cue["lift"])
        for i, strip in enumerate(strips):
            progress = cue["bands"][i]
            strip.location = (3.65-4*progress, .84, 1.95-.089*i)
            strip.scale.x = max(.001,8*progress)
    return animate
