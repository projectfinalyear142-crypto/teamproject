import { ArrowRight, PackageOpen } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Badge } from './UI';

export const resourceStatusTone = {
  available: 'green',
  open: 'green',
  interested: 'blue',
  withdrawn: 'red',
  completed: 'green',
};

export const resourceStatusLabel = {
  available: 'Available',
  open: 'Available',
  interested: 'Interested',
  withdrawn: 'Withdrawn',
  completed: 'Completed',
};

export default function ResourceCard({ resource }) {
  const coverPhoto = resource.images?.[0] || resource.imageUrl;
  const status = resource.status || 'available';

  return (
    <article className="resource-card">
      <div className="resource-visual">
        {coverPhoto ? <img className="resource-image" src={coverPhoto} alt={resource.title} loading="lazy" /> : <PackageOpen size={30} strokeWidth={1.5} />}
        <Badge tone={resourceStatusTone[status] || 'neutral'} dot>
          {resourceStatusLabel[status] || status}
        </Badge>
      </div>
      <div className="resource-body resource-body-compact">
        <h3>{resource.title}</h3>
        <div className="resource-bottom">
          <Link to={`/app/resources/${resource.id}`} className="button button-primary button-sm full-width">
            Open <ArrowRight size={15} />
          </Link>
        </div>
      </div>
    </article>
  );
}
