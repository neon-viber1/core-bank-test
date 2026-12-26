import { useId, useRef } from 'react';
import { sortFields, type Discovery } from './discovery.ts';

type DiscoveryControlsProps = {
  label: string;
  discovery: Discovery;
  onChange: (discovery: Discovery) => void;
  className: string;
  fieldClassName: string;
  buttonClassName: string;
};

export function DiscoveryControls({
  label, discovery, onChange, className, fieldClassName, buttonClassName,
}: DiscoveryControlsProps) {
  const id = useId();
  const searchInput = useRef<HTMLInputElement>(null);

  return (
    <form className={className} aria-label={label} onSubmit={(event) => event.preventDefault()}>
      <div className={fieldClassName}>
        <label htmlFor={`${id}-query`}>Search descriptions</label>
        <input
          id={`${id}-query`}
          ref={searchInput}
          type="search"
          value={discovery.query}
          onChange={(event) => onChange({ ...discovery, query: event.target.value })}
        />
      </div>
      <div className={fieldClassName}>
        <label htmlFor={`${id}-sort`}>Sort by</label>
        <select
          id={`${id}-sort`}
          value={discovery.field}
          onChange={(event) => onChange({ ...discovery, field: event.target.value as Discovery['field'] })}
        >
          {Object.entries(sortFields).map(([field, name]) => <option key={field} value={field}>{name}</option>)}
        </select>
      </div>
      <div className={fieldClassName}>
        <label htmlFor={`${id}-direction`}>Sort direction</label>
        <select
          id={`${id}-direction`}
          value={discovery.direction}
          disabled={discovery.field === 'default'}
          onChange={(event) => onChange({ ...discovery, direction: event.target.value as Discovery['direction'] })}
        >
          <option value="asc">Ascending</option>
          <option value="desc">Descending</option>
        </select>
      </div>
      <button
        type="button"
        className={buttonClassName}
        disabled={!discovery.query}
        onClick={() => {
          onChange({ ...discovery, query: '' });
          searchInput.current?.focus();
        }}
      >
        Clear search
      </button>
    </form>
  );
}
