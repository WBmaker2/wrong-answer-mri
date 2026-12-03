import type { ProblemMedia } from '../../shared/contracts';

export function ProblemMediaView({ media }: { media?: ProblemMedia }) {
  if (!media) return null;
  return (
    <figure className="problem-media">
      {media.type === 'image' && media.url ? (
        <img
          className="problem-media__image"
          src={media.url}
          alt={media.alt ?? media.caption ?? '문제 자료'}
          loading="lazy"
        />
      ) : null}
      {media.text ? (
        <blockquote className="problem-media__text">{media.text}</blockquote>
      ) : null}
      {media.caption ? <figcaption>{media.caption}</figcaption> : null}
    </figure>
  );
}
