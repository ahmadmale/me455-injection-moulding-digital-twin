/* catalog.js - what this machine can make.

   One entry per mould in the rack: the geometry the solver works with, the
   settings an operator would load with that mould, and what has to be changed
   on the machine. geo.type is the flow model (strip, disc or cup); shape is
   the object drawn round it. */

export const PRODUCTS = {
  strip: { name: 'Rectangular lid', noun: 'lid', color: '#d3261c', geo: { L: 120, W: 60 }, flow: 'Fills along one edge, as a strip.',
    set: { mat: 'PP', h: 2, Tm: 230, Tw: 30, Te: 90, tf: 1, ph: 35, tp: 3, tc: 1, te: 1, ncav: 2 }, tool: 'Two shallow cavities with a film gate along one edge.', eject: 'Ejector pins push the lid off.' },
  disc: { name: 'Round lid', noun: 'lid', color: '#1457c8', geo: { Rd: 50 }, flow: 'Fills from the centre outwards, as a disc.',
    set: { mat: 'PP', h: 2, Tm: 230, Tw: 30, Te: 90, tf: 1, ph: 35, tp: 3, tc: 1, te: 1, ncav: 2 }, tool: 'Two round cavities, each with a pin gate in its centre.', eject: 'Ejector pins push the lid off.' },
  case: { name: 'Phone case', noun: 'phone case', color: '#26282c', geo: { L: 150, W: 75 }, flow: 'Fills along the bottom edge, as a strip.',
    set: { mat: 'PE-LD', h: 1.6, Tm: 215, Tw: 30, Te: 85, tf: .8, ph: 20, tp: 2.5, tc: 1, te: 1, ncav: 2 }, tool: 'Two cavities with a core pin that leaves the camera opening.', eject: 'Ejector pins push the case off. It is soft, so it peels over its own rim.' },
  cup: { name: 'Drinking cup', noun: 'cup', color: '#1457c8', geo: { Rd: 33, Ht: 90 }, flow: 'Fills from the middle of the base, then up the wall.',
    set: { mat: 'PP', h: 1.4, Tm: 240, Tw: 25, Te: 90, tf: .6, ph: 45, tp: 1.5, tc: 1, te: 1.5, ncav: 2 }, tool: 'Two deep cavities with long cores.', eject: 'A stripper ring pushes the whole rim, because pins would punch through such a thin wall. Air loosens the base.' },
  cap: { name: 'Thermos cap', noun: 'thermos cap', color: '#12813f', geo: { Rd: 34, Ht: 45 }, flow: 'Fills from the top centre, then down the wall.',
    set: { mat: 'PP', h: 2.5, Tm: 235, Tw: 35, Te: 90, tf: .9, ph: 45, tp: 4, tc: 1, te: 3, ncav: 2 }, tool: 'Two cavities whose cores carry the screw thread.', eject: 'A rack and gears turn the cores out of the thread. Pushing the cap straight off would tear the thread.' },
  gear: { name: 'Gear wheel', noun: 'gear', color: '#efeade', geo: { Rd: 30 }, flow: 'Fills from the hub outwards, as a disc.',
    set: { mat: 'PE-HD', h: 4, Tm: 230, Tw: 40, Te: 100, tf: 1.2, ph: 35, tp: 7, tc: 1, te: 1, ncav: 4 }, tool: 'Four toothed cavities, one for each gear.', eject: 'Ejector pins push on the web between the hub and the rim.' }
};
export const KEYS = Object.keys(PRODUCTS);
export const FLOW = { strip: 'strip', case: 'strip', disc: 'disc', gear: 'disc', cup: 'cup', cap: 'cup' };
