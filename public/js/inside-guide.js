// Product examples refer to a layout. A registration alone does not identify a refit.
export function seatGuide(type, airline, k, cabin) {
  const layout = cabin.seats.find(s => s.k === k)?.ab;
  const privateJet = cabin.kind === "private";
  if (privateJet) return ["Swivel and slide", "Club seats often turn towards a table and slide away from the wall before reclining. Some pairs form a berth. The owner chooses the actual fit."];
  if (airline?.code === "AIC" && type === "A20N" && cabin.total === 164) {
    const [size, features] = {
      j:["40 in pitch · 7 in recline", "An adjustable footrest supports the legs while the seatback tilts. These are paired recliners with a shared centre armrest."],
      w:["32 in pitch · 4 in recline", "A four-way headrest supports the head on either side. There are still three seats on each side of the aisle."],
      y:["29 in pitch · 3 in recline", "The seatback tilts into the space behind it. Raising the tray gives the passenger behind more room to move."]
    }[k];
    return [size, features, "https://www.airindia.com/in/en/experience/airindia-fleet/airbus-a320neo.html"];
  }
  if (airline?.code === "AIC" && type === "A359" && k === "j" && cabin.total === 316)
    return ["Fully flat · 79 in bed", "Each suite has a sliding privacy door and direct aisle access. The leg support rises to meet the footwell as the backrest lowers into a horizontal bed.", "https://www.airindia.com/in/en/experience/airindia-fleet/airbus-a350-900/features.html"];
  if (k === "f") return ["Suite or wide recliner", "Long-haul suites can open into a fully flat bed. Look for a separate ottoman, personal storage and a large screen. Privacy doors depend on the cabin."];
  if (k === "j" && layout?.split("-").length === 2 && layout !== "1-1")
    return ["Business recliner", "A tilting backrest and leg support help spread your weight. Wider armrests often hold a folding tray and power outlet. A window passenger usually passes a neighbour to reach the aisle."];
  if (k === "j") return ["Sleeper seat", "A lie-flat seat opens to 180° between the back and lower body. The footwell can sit under the console ahead. Power, a reading light and a storage shelf are common. Some older seats stay angled."];
  if (k === "w") return ["Extra legroom", "A deeper recline, adjustable headrest and foot support are common. Trays often fold into a fixed armrest, so the seat can feel narrower than it looks."];
  return ["Upright or limited recline", "A hinged seatback moves into the row behind. Fixed-back designs preserve knee room. A tray table and literature pocket are typical. Screens, charging and adjustable headrests vary by aircraft."];
}

export function engineGuide(q) {
  if (q.prop) return ["Turboprop", "A turbine drives the propeller through a reduction gearbox. The blades move a large volume of air.", "Efficient at the lower speeds used on short sectors.", "Slower cruise and a more noticeable propeller beat near the wing."];
  if (/PW(1100|1500|1900)G/.test(q.name)) return ["Geared turbofan", "A reduction gear lets the fan turn more slowly than the turbine.", "The fan and turbine can each run closer to their most efficient speed, reducing fuel use and fan noise.", "The gearbox needs lubrication, cooling and inspection."];
  if (q.bpr >= 8) return ["High-bypass turbofan", "Most incoming air goes around the core. The turbine extracts energy from hot gas to drive the fan.", "Moving more air with a smaller change in speed helps reduce cruise fuel burn and jet noise.", "A large fan needs a wider nacelle, adding weight, drag and ground-clearance constraints."];
  if (q.fan) return ["Turbofan", "A central gas turbine drives the front fan. Air through the core and around it both contribute thrust.", "A compact fan can fit under a low wing and needs a smaller casing.", "Lower bypass designs generally produce more jet noise and use more fuel than newer high-bypass engines at similar thrust."];
  return ["Powerplant", "Engine fit varies by aircraft. The installation includes mounts and connections to the aircraft systems.", "More available thrust can improve climb performance.", "Higher installed power can add weight and maintenance costs."];
}

export const partGuide = {
  shell:["Fuselage", "Frames keep the body in shape. Longitudinal stiffeners support the skin between frames. The floor carries seats and divides the cabin from the hold."],
  windows:["Cabin windows", "Rounded corners spread stress around the opening. A replaceable inner scratch pane protects the structural panes from passengers and cleaning."],
  bins:["Overhead lockers", "The curved shell follows the cabin roof. A positive latch keeps luggage contained during turbulence. Ducts and wiring run behind the lining."],
  galley:["Galley and service units", "Latches restrain carts and ovens. Water, power and waste connections make these stations difficult to move when an airline changes the cabin layout."],
  fuel:["Wings and fuel", "The spars and ribs form a strong box. Sealed sections can carry fuel, distributing weight along the wing and easing bending loads in flight."],
  tail:["Tail surfaces", "The vertical fin steadies direction. The rudder controls yaw, while the horizontal tail and elevators balance the aircraft in pitch."],
  gear:["Landing gear", "Oil and compressed gas absorb touchdown loads. Wheel brakes convert motion into heat, and anti-skid control limits wheel lock."],
  hold:["Lower hold", "Bags travel loose behind nets or in containers shaped to fit the rounded hull. Loading teams distribute weight to keep the centre of gravity within limits."],
  cargo:["Main deck cargo", "A reinforced floor carries concentrated loads. Rollers help move pallets, and locks secure them against movement during takeoff and landing."],
  hot:["Combustor and turbine", "Compressed air mixes with fuel and burns continuously. Hot gas turns turbine stages coupled to the compressor and fan. Cooling passages protect blades from the heat."],
  screens:["Flight displays", "The blue and brown horizon shows pitch and bank. Navigation displays show direction and route. Tiny BOM estimates motion from its model. Ground speed differs from airspeed."],
  autopilot:["Autopilot controls", "Pilots select targets such as heading, altitude and speed here. The flight display confirms which guidance modes are active."],
  thrust:["Thrust levers", "The levers request engine power. On many modern aircraft digital engine controllers manage fuel flow and protect operating limits."],
  overhead:["Overhead panel", "Grouped switches control shared systems such as electrical power, fuel pumps, cabin air and lighting."],
  seats:["Pilot seats", "Height and fore-aft adjustment line the pilot’s eyes up with the windscreen and instruments while keeping the rudder pedals within reach."]
};
