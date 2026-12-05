// Selectable cars (Kenney car-kit, CC0). Cosmetic only: every car uses the same physics.
// paintCell = which 32 px column of the shared 512 px colormap holds the body paint
// (rows 128-255), found by checking each model's body UVs.
export interface CarModel {
  id: string;
  name: string;
  file: string;
  scale: number;
  paintCell: number;
}

export const CAR_MODELS: CarModel[] = [
  { id: 'muscle', name: 'Muscle GT', file: 'car/sedan-sports.glb', scale: 1.5, paintCell: 13 },
  { id: 'saloon', name: 'Super Saloon', file: 'car/sedan.glb', scale: 1.5, paintCell: 13 },
  { id: 'sport-sedan', name: 'Sport Sedan', file: 'car/hatchback-sports.glb', scale: 1.45, paintCell: 7 },
  { id: 'offroader', name: 'Off-Roader', file: 'car/suv-luxury.glb', scale: 1.4, paintCell: 9 },
  { id: 'formula', name: 'Formula', file: 'car/race.glb', scale: 1.5, paintCell: 13 },
];

export const DEFAULT_CAR = CAR_MODELS[0]!.id;

export function carModel(id: string | undefined): CarModel {
  return CAR_MODELS.find((c) => c.id === id) ?? CAR_MODELS[0]!;
}

// Remember the player's pick in this browser (a convenience; falls back to the default).
const KEY = 'chaitech.car';
export function loadCarChoice(): string {
  try {
    return carModel(localStorage.getItem(KEY) ?? undefined).id;
  } catch {
    return DEFAULT_CAR;
  }
}
export function saveCarChoice(id: string) {
  try {
    localStorage.setItem(KEY, id);
  } catch {
    /* storage blocked: choice just isn't remembered */
  }
}
