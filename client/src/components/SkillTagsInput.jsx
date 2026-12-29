import { useState } from 'react';
import { Plus, X } from 'lucide-react';
import { Button } from './UI';

export default function SkillTagsInput({ skills = [], onChange, label = 'What skills can you provide?', placeholder = 'Enter your skills ', id = 'skills-input', maxSkills = 20 }) {
  const [value, setValue] = useState('');
  const add = () => {
    const clean = value.trim().replace(/\s+/g, ' ');
    if (!clean || skills.length >= maxSkills) return;
    if (!skills.some((skill) => skill.toLowerCase() === clean.toLowerCase())) onChange([...skills, clean].slice(0, maxSkills));
    setValue('');
  };
  const remove = (skill) => onChange(skills.filter((item) => item !== skill));
  return <div className="skill-tags-field">
    <label className="skill-tags-label" htmlFor={id}>{label}</label>
    <div className="skill-tags-editor">
      {skills.length > 0 && <div className="skill-tags-list">{skills.map((skill) => <span className="skill-tag" key={skill}>{skill}<button type="button" onClick={() => remove(skill)} aria-label={`Remove ${skill}`}><X size={13} /></button></span>)}</div>}
      <div className="skill-tags-entry"><input id={id} value={value} onChange={(event) => setValue(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ',') { event.preventDefault(); add(); } }} placeholder={placeholder} maxLength={60} /><Button type="button" variant="secondary" size="sm" onClick={add} disabled={!value.trim() || skills.length >= maxSkills}><Plus size={14} />Add</Button></div>
    </div>
    <span className="skill-tags-hint">Add each skill separately. Press Enter to add a tag.</span>
  </div>;
}
