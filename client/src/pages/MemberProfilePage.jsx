import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, MapPin, ShieldCheck, Sparkles, Star, UserRound, UsersRound } from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api/client';
import { Avatar, Badge, ErrorState, LoadingState, formatDate } from '../components/UI';

export default function MemberProfilePage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const result = await api.get(`/users/${id}/profile`);
      setData(result);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  if (loading) return <LoadingState label="Loading member profile…" />;
  if (error || !data) return <ErrorState message={error || 'Member profile unavailable.'} onRetry={load} />;

  const { user, ratingSummary, reviews } = data;
  const skills = user.contributions?.skilled?.enabled ? (user.contributions.skilled.skills || []) : [];

  return (
    <div className="profile-page member-profile-page">
      <div className="detail-back">
        <button type="button" className="back-button" onClick={() => navigate(-1)}>
          <ArrowLeft size={16} /> Back
        </button>
      </div>

      <div className="profile-grid">
        <section className="profile-card profile-identity">
          <div className="profile-cover" />
          <div className="profile-identity-content">
            <Avatar name={user.name} size="xl" />
            <div className="profile-name-row">
              <div>
                <h3>{user.name}</h3>
                <p>{user.areaLabel}</p>
              </div>
              <Badge tone="green" dot>Community member</Badge>
            </div>
            <div className="profile-detail-list">
              <div><span><UserRound size={16} />Member since</span><strong>{user.createdAt ? new Date(user.createdAt).toLocaleDateString('en', { month: 'long', year: 'numeric' }) : 'Recently'}</strong></div>
              <div><span><MapPin size={16} />Approximate area</span><strong>{user.areaLabel}</strong></div>
              <div>
                <span><Star size={16} />Helper rating</span>
                <strong>
                  {ratingSummary.totalReviews
                    ? `${ratingSummary.averageRating} / 5 (${ratingSummary.totalReviews} review${ratingSummary.totalReviews === 1 ? '' : 's'})`
                    : 'No reviews yet'}
                </strong>
              </div>
            </div>
          </div>
        </section>

        <section className="profile-card">
          <div className="profile-card-heading">
            <div>
              <p className="eyebrow">HOW THEY CONTRIBUTE</p>
              <h3>Skills & assistance</h3>
            </div>
            <ShieldCheck size={18} />
          </div>
          <div className="member-contributions">
            {skills.length > 0 && (
              <div>
                <p className="muted-small"><Sparkles size={14} /> Skilled assistance</p>
                <div className="chip-row">{skills.map((skill) => <span className="skill-chip" key={skill}>{skill}</span>)}</div>
              </div>
            )}
            {user.contributions?.general && (
              <p className="muted-small"><UsersRound size={14} /> Available for general neighbourhood assistance</p>
            )}
            {skills.length === 0 && !user.contributions?.general && (
              <p className="muted-small">No public helper preferences listed.</p>
            )}
          </div>
        </section>

        <section className="profile-card member-reviews-card">
          <div className="profile-card-heading">
            <div>
              <p className="eyebrow">COMMUNITY FEEDBACK</p>
              <h3>Helper ratings & reviews</h3>
            </div>
            <div className="rating-summary-pill">
              <Star size={16} className="star-filled" fill="currentColor" />
              <strong>{ratingSummary.totalReviews ? ratingSummary.averageRating : '—'}</strong>
              <span>({ratingSummary.totalReviews} review{ratingSummary.totalReviews === 1 ? '' : 's'})</span>
            </div>
          </div>

          {reviews.length === 0 ? (
            <p className="muted-small">No helper reviews have been posted yet.</p>
          ) : (
            <div className="review-list">
              {reviews.map((review) => (
                <article className="review-card" key={review.id}>
                  <div className="review-card-top">
                    <div className="stars-row" aria-label={`${review.rating} out of 5 stars`}>
                      {[1, 2, 3, 4, 5].map((value) => (
                        <Star key={value} size={15} className={value <= review.rating ? 'star-filled' : 'star-empty'} fill="currentColor" />
                      ))}
                    </div>
                    <small className="muted-small">{formatDate(review.createdAt, true)}</small>
                  </div>
                  {review.comment ? <p className="review-comment">{review.comment}</p> : <p className="muted-small">Rated without a written comment.</p>}
                  <div className="review-card-footer">
                    <span>Reviewed by <strong>{review.reviewer?.name || 'Neighbour'}</strong></span>
                    {review.request?.title && <span>{review.request.title}</span>}
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
