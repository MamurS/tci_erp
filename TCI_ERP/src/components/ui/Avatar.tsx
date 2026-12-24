/** A person as a disc of initials: a list of people is scanned by it. */

/** «Gulnora Ergasheva» → GE; an address → the first letters of its words. */
function initialsOf(name: string): string {
  const words = (name.includes('@') ? name.split('@')[0]! : name).split(/[\s._-]+/).filter(Boolean)
  return ((words[0]?.[0] ?? '') + (words[1]?.[0] ?? '')).toUpperCase() || '·'
}

export function Avatar({ name }: { name: string }) {
  return (
    <span
      aria-hidden
      className="flex size-9 shrink-0 items-center justify-center rounded-full bg-accent-100 text-caption font-semibold text-accent-800"
    >
      {initialsOf(name)}
    </span>
  )
}
