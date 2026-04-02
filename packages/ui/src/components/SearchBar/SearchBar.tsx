import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useHistory, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { SearchIcon } from '../Icons/Search';
import s from './SearchBar.module.css';

export const SearchBar = () => {
  const { t } = useTranslation();
  const { search, pathname } = useLocation();
  const history = useHistory();
  const [value, setValue] = useState(() => new URLSearchParams(search).get('search') || '');
  const debounceRef = useRef<ReturnType<typeof setTimeout>>();

  useEffect(() => {
    const urlSearch = new URLSearchParams(search).get('search') || '';
    setValue(urlSearch);
  }, [search]);

  const updateUrl = useCallback(
    (searchValue: string) => {
      const params = new URLSearchParams(search);
      if (searchValue.trim()) {
        params.set('search', searchValue.trim());
      } else {
        params.delete('search');
      }
      params.delete('page');
      history.push({ pathname, search: params.toString() });
    },
    [search, pathname, history]
  );

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const newValue = e.target.value;
    setValue(newValue);
    clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => updateUrl(newValue), 300);
  };

  const handleClear = () => {
    setValue('');
    clearTimeout(debounceRef.current);
    updateUrl('');
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      clearTimeout(debounceRef.current);
      updateUrl(value);
    }
    if (e.key === 'Escape') {
      handleClear();
    }
  };

  return (
    <div className={s.searchBar}>
      <SearchIcon />
      <input
        type="text"
        value={value}
        onChange={handleChange}
        onKeyDown={handleKeyDown}
        placeholder={t('QUEUE.SEARCH.PLACEHOLDER')}
        className={s.input}
      />
      {value && (
        <button className={s.clearBtn} onClick={handleClear} type="button" aria-label={t('QUEUE.SEARCH.CLEAR')}>
          &times;
        </button>
      )}
    </div>
  );
};
