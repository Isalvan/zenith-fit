import leg from './img/legs.webp'
import pull from './img/pull.webp'
import run from './img/run.webp'
import hand from './img/hand.webp'
import torso from './img/torso.webp'
export { torso, run }
export function photo(name: string) {
  return /pierna|inferior|sentadilla/i.test(name)
    ? leg
    : /espalda|bíceps|tirón/i.test(name)
      ? pull
      : /carrera|ciclismo|correr|cardio/i.test(name)
        ? run
        : /torso|pecho|empuje/i.test(name)
          ? torso
          : hand
}
