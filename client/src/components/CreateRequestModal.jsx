import { useState } from 'react';
import { ArrowRight, Check, Info, Sparkles, WandSparkles } from 'lucide-react';
import { api } from '../api/client';
import { CATEGORIES, CATEGORY_SKILLS } from '../constants';
import ImageUploadField from './ImageUploadField';
import SkillTagsInput from './SkillTagsInput';
import { useToast } from '../context/ToastContext';
import { useAuth } from '../context/AuthContext';
import { Badge, Button, Modal } from './UI';

const initial = { title: '', description: '', category: 'Other', requiredSkills: [], requestType: 'General Assistance', urgency: 'Normal', generalTasks: '', imageUrl: '' };

export default function CreateRequestModal({ onClose, onCreated }) {
  const { toast } = useToast();
  const { community } = useAuth();
  const [form, setForm] = useState(initial);
  const [classification, setClassification] = useState(null);
  const [classifying, setClassifying] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const update = (key, value) => { setForm((old) => ({ ...old, [key]: value })); setError(''); };

  const classify = async () => {
    if (form.title.trim().length < 3 || form.description.trim().length < 10) { setError('Add a title and a little more detail before getting a suggestion.'); return; }
    setClassifying(true); setError('');
    try {
      const result = await api.post('/ai/classify-request', { title: form.title, description: form.description });
      const suggestion = result.classification;
      setClassification(suggestion);
      setForm((old) => ({ ...old, category: suggestion.category, requiredSkills: suggestion.requiredSkills, requestType: suggestion.requestType, urgency: suggestion.urgency }));
    } catch (err) { setError(err.message); } finally { setClassifying(false); }
  };

  const changeCategory = (category) => {
    update('category', category);
    setForm((old) => ({ ...old, category, requiredSkills: old.requestType === 'General Assistance' ? [] : (CATEGORY_SKILLS[category] || []) }));
  };
  const changeType = (requestType) => {
    setForm((old) => ({ ...old, requestType, requiredSkills: requestType === 'General Assistance' ? [] : (old.requiredSkills.length ? old.requiredSkills : CATEGORY_SKILLS[old.category] || []) }));
  };

  const submit = async (event) => {
    event.preventDefault(); setSubmitting(true); setError('');
    try {
      const result = await api.post('/requests', { ...form, categorySource: classification?.source || 'user', classificationConfidence: classification?.confidence || 0 });
      toast(result.matchedHelperCount ? `Request published. ${result.matchedHelperCount} eligible neighbour${result.matchedHelperCount === 1 ? '' : 's'} can see it.` : 'Request published. We’ll notify eligible neighbours when they are available.');
      onCreated?.(result.request); onClose();
    } catch (err) { setError(err.message); } finally { setSubmitting(false); }
  };

  return <Modal title="Ask your neighbourhood" eyebrow="NEW HELP REQUEST" onClose={onClose} wide>
    <form onSubmit={submit} className="request-form">
      <div className="form-intro"><span className="form-step">01</span><p>Describe what you need in your own words. You stay in control of the category and who can help.</p></div>
      <div className="form-grid"><label className="field field-full"><span>What do you need help with? <em>Required</em></span><input value={form.title} onChange={(event) => update('title', event.target.value)} maxLength={120} required /></label><label className="field field-full"><span>Tell your neighbours a little more <em>Required</em></span><textarea value={form.description} onChange={(event) => update('description', event.target.value)} rows={4} maxLength={2000} required /></label></div>
      <div className="classify-row"><div><WandSparkles size={18} /><span>Get a category suggestion</span><small>AI assists. You decide.</small></div><Button type="button" variant="secondary" size="sm" onClick={classify} loading={classifying}><Sparkles size={15} />Suggest details</Button></div>
      {classification && <div className={`classification-result ${classification.needsConfirmation ? 'classification-uncertain' : ''}`}><div className="classification-heading"><span className="classification-icon"><Check size={16} /></span><div><strong>{classification.source === 'ai' ? 'AI suggestion ready' : 'Local suggestion ready'}</strong><p>{classification.reason}</p></div><Badge tone={classification.needsConfirmation ? 'orange' : 'green'}>{Math.round(classification.confidence * 100)}% confidence</Badge></div>{classification.needsConfirmation && <p className="classification-warning"><Info size={15} />Please confirm or correct the details below before publishing.</p>}</div>}
      <div className="form-section-heading"><span className="form-step">02</span><h3>Review the details</h3></div>
      <div className="form-grid"><label className="field"><span>Category</span><select value={form.category} onChange={(event) => changeCategory(event.target.value)}>{CATEGORIES.map((category) => <option key={category}>{category}</option>)}</select></label><label className="field"><span>Who can help?</span><select value={form.requestType} onChange={(event) => changeType(event.target.value)}><option>General Assistance</option><option>Skilled Assistance</option><option>Both</option></select></label><label className="field field-full"><span>Urgency</span><select value={form.urgency} onChange={(event) => update('urgency', event.target.value)}><option>Low</option><option>Normal</option><option>High</option><option>Urgent</option></select></label><ImageUploadField value={form.imageUrl} onChange={(url) => update('imageUrl', url)} folder="requests" onUploadingChange={setUploadingImage} /></div>
      {form.requestType !== 'General Assistance' && <SkillTagsInput skills={form.requiredSkills} onChange={(requiredSkills) => update('requiredSkills', requiredSkills)} label="Required skills" placeholder="Enter required skills" id="required-skills-input" maxSkills={8} />}
      {form.requestType === 'Both' && <label className="field"><span>What general tasks are also needed?</span><input value={form.generalTasks} onChange={(event) => update('generalTasks', event.target.value)} maxLength={500} /></label>}
      <div className="privacy-note"><Info size={17} /><p>{community?.communityType === 'locality' ? <>Your request will be visible only to eligible neighbours in your <strong>shared locality</strong>. Your exact location is shared separately, only after you consent.</> : <>Your request will be visible only to eligible neighbours within <strong>2 km</strong> of your private community centre. Your exact location is shared separately, only after you consent.</>}</p></div>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="modal-actions"><Button type="button" variant="quiet" onClick={onClose}>Cancel</Button><Button type="submit" loading={submitting} disabled={uploadingImage}>Post request<ArrowRight size={16} /></Button></div>
    </form>
  </Modal>;
}
