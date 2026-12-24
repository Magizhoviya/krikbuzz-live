function pick(list, seed) {
  const index = Math.abs(seed) % list.length;
  return list[index];
}

export function buildSystemCommentary(ball) {
  const { batter, bowler, runs, extras, extrasType, wicket, dismissalType, seq, freeHitDelivery } =
    ball;

  if (wicket) {
    const byType = {
      bowled: [
        `${bowler} hits the timber! ${batter} is bowled.`,
        `Clean through the gate. ${bowler} flattens off stump to remove ${batter}.`,
        `Bowled! ${batter} plays across the line and ${bowler} strikes.`,
      ],
      caught: [
        `${batter} holes out off ${bowler}. Good catch in the ring.`,
        `Caught! ${bowler} draws the mistimed loft from ${batter}.`,
        `In the air and taken cleanly. ${batter} departs off ${bowler}.`,
      ],
      lbw: [
        `Trapped in front! ${batter} given lbw off ${bowler}.`,
        `Plumb on the pad. ${bowler} gets the lbw decision against ${batter}.`,
        `LBW! ${batter} misses the flick and ${bowler} celebrates.`,
      ],
      run_out: [
        `Direct hit! ${batter} is run out pushing for the extra run.`,
        `Mix-up between the wickets and ${batter} is well short. Run out.`,
        `Sharp throw from the field beats ${batter} to the crease.`,
      ],
      stumped: [
        `Stumped! ${batter} steps down, misses ${bowler}, and the keeper whips the bails off.`,
        `Drawn forward and beaten in flight. ${batter} is stumped off ${bowler}.`,
      ],
    };
    return pick(byType[dismissalType] || byType.caught, seq);
  }

  if (extrasType === 'wide') {
    const templates = [
      `Wide from ${bowler}, drifting outside the guideline. ${extras} added.`,
      `Straying down leg, called wide. ${extras} extra${extras > 1 ? 's' : ''}.`,
      `Too wide outside off from ${bowler}. Bonus run${extras > 1 ? 's' : ''} to the batting side.`,
    ];
    return pick(templates, seq);
  }

  if (extrasType === 'noball') {
    const prefix = freeHitDelivery ? 'Another no-ball!' : 'Overstepping!';
    if (runs > 0) {
      return `${prefix} ${bowler} concedes a no-ball and ${batter} puts it away for ${runs}. Free hit next.`;
    }
    return `${prefix} No-ball called against ${bowler}. Free hit coming up.`;
  }

  if (extrasType === 'bye') {
    const templates = [
      `Beats everyone including the keeper. ${extras} bye${extras > 1 ? 's' : ''} taken.`,
      `Past the outside edge and away. ${extras} bye${extras > 1 ? 's' : ''} added.`,
    ];
    return pick(templates, seq);
  }

  if (extrasType === 'legbye') {
    const templates = [
      `Off the pad into the gap. ${extras} leg-bye${extras > 1 ? 's' : ''}.`,
      `${bowler} hits the thigh pad and they scramble ${extras} leg-bye${extras > 1 ? 's' : ''}.`,
    ];
    return pick(templates, seq);
  }

  if (runs === 6) {
    const templates = [
      `Six! ${batter} launches ${bowler} cleanly over the rope.`,
      `Slogged high and deep over mid-wicket. Six off ${bowler}.`,
      `Right out of the middle. ${batter} sends ${bowler} into the stands.`,
    ];
    return pick(templates, seq);
  }

  if (runs === 4) {
    const templates = [
      `Four! ${batter} threads ${bowler} through the gap.`,
      `Crisp timing from ${batter}. Raced away to the fence off ${bowler}.`,
      `Four runs. ${batter} punishes a loose length from ${bowler}.`,
    ];
    return pick(templates, seq);
  }

  if (runs === 3) {
    return `Well placed into the deep by ${batter}. They push hard and run three off ${bowler}.`;
  }

  if (runs === 2) {
    const templates = [
      `Worked into space by ${batter} for a quick brace off ${bowler}.`,
      `Tucked behind square and they come back comfortably for two.`,
    ];
    return pick(templates, seq);
  }

  if (runs === 1) {
    const templates = [
      `${batter} drops it into the gap and rotates strike off ${bowler}.`,
      `Single taken to the deep. Good awareness from ${batter}.`,
      `Pushed to mid-off for one by ${batter}.`,
      `Nudged square on the leg side for a single.`,
    ];
    return pick(templates, seq);
  }

  const dots = [
    `Dot ball. ${bowler} keeps ${batter} quiet on a tight length.`,
    `Good stop in the ring. No run off ${bowler}.`,
    `${batter} defends solidly back down the pitch.`,
    `Hard length from ${bowler}, tapped to cover for no run.`,
    `Beaten outside off. Sharp delivery from ${bowler}.`,
  ];
  return pick(dots, seq);
}
