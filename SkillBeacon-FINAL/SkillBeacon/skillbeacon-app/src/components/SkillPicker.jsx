import React, { useMemo, useState } from 'react';

const CATALOG = [
  'Academic writing', 'Algorithms', 'Android development', 'Animation', 'Arduino', 'Artificial intelligence',
  'AutoCAD', 'Baking', 'Blender / 3D', 'C', 'C++', 'Canva', 'Chess', 'Cloud computing', 'Communication',
  'Computer networks', 'Cooking', 'Content writing', 'Cybersecurity', 'Data analysis', 'Data science',
  'Data structures', 'Django', 'Docker', 'DSA interview prep', 'Excel', 'Figma', 'Finance', 'Flutter',
  'French', 'Guitar', 'Graphic design', 'Java', 'JavaScript', 'Kotlin', 'Machine learning', 'Mathematics',
  'Microsoft PowerPoint', 'MongoDB', 'Node.js', 'Photography', 'Physics', 'Premiere Pro', 'Python', 'React',
  'Robotics', 'Rust', 'SQL', 'Statistics', 'UI/UX design', 'Video editing', 'Web development', 'Writing', 'Yoga'
];

function cleanSkill(value) {
  return String(value || '').trim().replace(/\s+/g, ' ').slice(0, 60);
}

export default function SkillPicker({ title, subtitle, tone = 'teach', value = [], onChange }) {
  const [query, setQuery] = useState('');
  const [customSkill, setCustomSkill] = useState('');
  const selected = Array.isArray(value) ? value : [];
  const selectedLower = new Set(selected.map((item) => String(item).toLowerCase()));
  const filtered = useMemo(() => CATALOG.filter((skill) =>
    skill.toLowerCase().includes(query.trim().toLowerCase()) && !selectedLower.has(skill.toLowerCase())
  ).slice(0, 12), [query, selectedLower.size, selected.join('|')]);

  function addSkill(raw) {
    const skill = cleanSkill(raw);
    if (!skill || selectedLower.has(skill.toLowerCase())) return;
    onChange([...selected, skill]);
    setQuery('');
    setCustomSkill('');
  }

  function removeSkill(skill) {
    onChange(selected.filter((item) => item !== skill));
  }

  return (
    <section className={`skill-picker ${tone}`}>
      <div className="picker-heading">
        <div>
          <div className="picker-title">{title}</div>
          <div className="picker-subtitle">{subtitle}</div>
        </div>
        <span className="count-pill">{selected.length} added</span>
      </div>

      <div className="selected-skills" aria-live="polite">
        {selected.length ? selected.map((skill) => (
          <button type="button" className="skill-chip removable" key={skill} onClick={() => removeSkill(skill)} aria-label={`Remove ${skill}`}>
            {skill}<span aria-hidden="true">×</span>
          </button>
        )) : <span className="picker-empty">No skills added yet. Start with a suggestion or create your own.</span>}
      </div>

      <label className="field-label" htmlFor={`${tone}-skill-search`}>Find a skill</label>
      <div className="skill-search-wrap">
        <span className="search-glyph" aria-hidden="true">⌕</span>
        <input id={`${tone}-skill-search`} className="skill-search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search Python, design, guitar…" autoComplete="off" />
        {query && <button className="icon-clear" type="button" onClick={() => setQuery('')} aria-label="Clear search">×</button>}
      </div>

      <div className="suggestion-list">
        {filtered.map((skill) => <button type="button" className="suggestion-chip" key={skill} onClick={() => addSkill(skill)}><span>＋</span>{skill}</button>)}
        {query.trim() && !selectedLower.has(cleanSkill(query).toLowerCase()) && !CATALOG.some((skill) => skill.toLowerCase() === cleanSkill(query).toLowerCase()) && (
          <button type="button" className="suggestion-chip custom-suggestion" onClick={() => addSkill(query)}><span>＋</span>Add “{cleanSkill(query)}” as a custom skill</button>
        )}
      </div>

      <form className="custom-skill-form" onSubmit={(e) => { e.preventDefault(); addSkill(customSkill); }}>
        <input value={customSkill} onChange={(e) => setCustomSkill(e.target.value)} maxLength={60} placeholder="Or type any skill…" aria-label={`Custom ${title} skill`} />
        <button type="submit" disabled={!cleanSkill(customSkill)}>Add skill</button>
      </form>
      <p className="picker-footnote">No fixed skill limit. Add a niche, hobby, language, course, or tool—anything you can genuinely teach or want to learn.</p>
    </section>
  );
}
