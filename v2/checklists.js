/* The whole content layer of an inspection. Adding an appliance type means
   adding an entry here and touching no application code.

   Deliberately no code-section citations: the exact NFPA / IRC references
   belong against the real extract, and a plausible-looking wrong citation on
   a customer's report is worse than none. */
window.CHECKLISTS = {

  'fireplace-wood': {
    name: 'Wood burning fireplace',
    stages: [
      { key: 'outside', name: 'Outside and the crown', items: [
        { key: 'stack',    label: 'Chimney exterior',        help: 'Brick, block or stucco above the roofline. Look for spalling, cracked joints, lean.', photo: true },
        { key: 'crown',    label: 'Crown',                   help: 'The concrete wash on top. Cracks, missing slope, no overhang.', photo: true },
        { key: 'cap',      label: 'Cap and spark arrestor',  help: 'Present, secured, screen intact.', photo: true },
        { key: 'flashing', label: 'Flashing',                help: 'Where the chimney meets the roof. Sealant, step flashing, rust.', photo: true },
        { key: 'height',   label: 'Height above the roof',   help: 'Does it clear the roofline by enough to draft properly.', photo: true }
      ]},
      { key: 'flue', name: 'The flue', items: [
        { key: 'liner',    label: 'Liner condition',         help: 'Clay tiles cracked or shifted, metal liner damaged, or unlined.', photo: true },
        { key: 'creosote', label: 'Creosote build-up',       help: 'How much, and which stage. Photograph the worst of it.', photo: true },
        { key: 'blockage', label: 'Blockage or nesting',     help: 'Animals, leaves, fallen tile, debris on the smoke shelf.', photo: true }
      ]},
      { key: 'chamber', name: 'Damper and smoke chamber', items: [
        { key: 'damper',   label: 'Damper',                  help: 'Opens and closes fully, seals, not rusted shut or missing.', photo: true },
        { key: 'smokech',  label: 'Smoke chamber',           help: 'Parged smooth or raw corbelled brick. Gaps, missing mortar.', photo: true },
        { key: 'shelf',    label: 'Smoke shelf',             help: 'Debris sitting on it.', photo: false }
      ]},
      { key: 'firebox', name: 'Firebox and hearth', items: [
        { key: 'fbwalls',  label: 'Firebox walls and floor', help: 'Cracked or burned-through firebrick, missing mortar.', photo: true },
        { key: 'lintel',   label: 'Lintel',                  help: 'The steel over the opening. Sag, rust, cracking above it.', photo: true },
        { key: 'hearth',   label: 'Hearth extension',        help: 'How far the non-combustible floor runs out in front.', photo: true }
      ]},
      { key: 'safety', name: 'Safety in the room', items: [
        { key: 'clear',    label: 'Clearance to combustibles', help: 'Mantel, trim, furniture, anything that can burn close to the opening.', photo: true },
        { key: 'alarms',   label: 'Smoke and CO alarms',     help: 'Present on the level with the appliance.', photo: false },
        { key: 'draft',    label: 'Draft test',              help: 'Does it pull. Note any spillage into the room.', photo: false }
      ]}
    ]
  },

  'gas-logs': {
    name: 'Gas log set',
    stages: [
      { key: 'appliance', name: 'The appliance', items: [
        { key: 'logs',     label: 'Log set and burner',      help: 'Logs placed as the maker intended, burner ports clear, no cracked logs.', photo: true },
        { key: 'pilot',    label: 'Pilot and thermocouple',  help: 'Lights, holds, flame sits on the thermocouple.', photo: true },
        { key: 'valve',    label: 'Gas valve and connection',help: 'Shut-off reachable, connector in good order, no smell.', photo: true },
        { key: 'flame',    label: 'Flame picture',           help: 'Colour and shape once it has run a few minutes. Sooting, lifting, rollout.', photo: true }
      ]},
      { key: 'venting', name: 'Venting', items: [
        { key: 'damperstop', label: 'Damper stop',           help: 'A vented set needs the damper fixed open. Is the clamp or stop fitted.', photo: true },
        { key: 'vent',     label: 'Vent or flue condition',  help: 'Liner, connector, joints, support.', photo: true },
        { key: 'spill',    label: 'Spillage test',           help: 'Hold a smoke source at the opening after a few minutes of run time.', photo: false }
      ]},
      { key: 'safety2', name: 'Safety in the room', items: [
        { key: 'clear2',   label: 'Clearance to combustibles', help: 'Mantel, trim, screens, anything close to the opening.', photo: true },
        { key: 'alarms2',  label: 'Smoke and CO alarms',     help: 'A CO alarm matters most on a gas appliance.', photo: false },
        { key: 'glass',    label: 'Glass and screen',        help: 'If fitted: cracks, gasket, barrier screen present.', photo: true }
      ]}
    ]
  },

  'dryer-vent': {
    name: 'Dryer vent',
    stages: [
      { key: 'run', name: 'The run', items: [
        { key: 'duct',     label: 'Duct material and route', help: 'Rigid or foil, length, number of bends, crushed sections.', photo: true },
        { key: 'lint',     label: 'Lint load',               help: 'How much came out. Photograph it.', photo: true },
        { key: 'connect',  label: 'Connection at the dryer', help: 'Clamped, not taped, not kinked behind the machine.', photo: true }
      ]},
      { key: 'term', name: 'Termination', items: [
        { key: 'hood',     label: 'Exterior hood',           help: 'Flap opens, no screen, no nesting.', photo: true },
        { key: 'flow',     label: 'Air flow at the hood',    help: 'Note what you felt with the dryer running.', photo: false }
      ]}
    ]
  }
};
