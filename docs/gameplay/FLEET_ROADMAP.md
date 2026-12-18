# Original fleet, bus controls and garage economy

The goal is hundreds of useful fleet choices over time, not hundreds of paint swaps passed off as new trucks. Keep a public count of original base vehicles, distinct verified configurations, and cosmetics separately.

## Reference, not source assets

- [Bus Simulator Indonesia (Maleo)](https://play.google.com/store/apps/details?id=com.maleo.bussimulatorid): legible mobile controls and personal livery. Design our own steering/pedal layout, keep it adjustable, and keep door, parking brake and camera actions reachable in the cab.
- [Bus Simulator: Ultimate (Zuuks)](https://play.google.com/store/apps/details?id=com.zuuks.bus.simulator.ultimate): an intercity fleet and route-management loop. Tie income to completed services, not to ads or real-money upgrades.
- [The Bus (TML)](https://neu.tml-studios.de/en/spiele/the-bus/) and [Bus Simulator 21 Next Stop](https://www.bussimulator.com/legacy/en/): varied coaches and city buses with distinct cabin and passenger needs. Original mountain minibus, regional coach and compact intercity coach first; long, articulated and double-deck bodies need routes they can actually turn on.
- [ETS2/ATS trailer ownership (SCS)](https://blog.scssoft.com/2018/08/update-132-appetizer-trailer-ownership.html): separately owned and configurable trailers. Implement an actual coupling, mass, axle placement, brakes, reverse articulation and cargo restraints before calling a trailer playable.

## Current economy baseline

New games start at 2,500 CR. The Zoji Ridge Express has a 2,100 CR base completion reward, before mission modifiers and operating costs. Existing shared upgrades cost 850 CR (all-terrain tires), 950 CR (brakes), 1,100 CR (suspension), and 1,350 CR (turbo). These are in-game credits, not real currency.

Show cost, installed status, balance and a measured effect before purchase. Useful bus choices should trade off grip, brake heat, carrying capacity, comfort, mass and route access, rather than making every upgrade strictly better. Use one durable save transaction; insufficient funds and duplicate installs cannot charge. Compare prices with typical net mission payouts and test repeat runs before changing the balance.

## Scaling variety

1. Finish original short-wheelbase truck and coach; add a genuinely distinct short mountain minibus and heavy cargo chassis with tested turn radius, visibility and stopping distance.
2. Make configuration combinations explicit: wheelbase, axles, body, drivetrain, payload, seating and coupling fit have rules. Placards and missions read those rules; use the same stats in the garage and the drive.
3. Add verified truck body/trailer families (flatbed, tanker, logging, low-loader) and bus roles (shuttle, rural line, intercity, expedition). Let legal combinations share authored components and separate physics values, without loading the whole catalog in one scene.
4. Use distance LODs, on-demand asset loading, and reusable texture sets. Carry the portable catalog into native builds with original meshes and branding. Test each distinct configuration’s limits before listing it as playable.
