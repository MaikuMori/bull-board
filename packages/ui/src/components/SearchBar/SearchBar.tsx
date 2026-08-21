import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useHistory, useLocation } from 'react-router-dom';
import { Button } from '../Button/Button';
import { CloseIcon } from '../Icons/Close';
import { SearchIcon } from '../Icons/Search';
import s from './SearchBar.module.css';

const HELP_ROWS = [
  { code: 'timeout', key: 'QUEUE.SEARCH.HELP_TEXT' },
  { code: 'id:123', key: 'QUEUE.SEARCH.HELP_ID' },
  { code: 'jobData.userId:"abc"', key: 'QUEUE.SEARCH.HELP_DATA' },
  { code: 'error:"timeout"', key: 'QUEUE.SEARCH.HELP_ERROR' },
  { code: 'returnValue:"ok"', key: 'QUEUE.SEARCH.HELP_RETURN' },
  { code: 'name:email AND error:*', key: 'QUEUE.SEARCH.HELP_COMBINE' },
] as const;

export const SearchBar = () => {
  const { t } = useTranslation();
  const { search, pathname } = useLocation();
  const history = useHistory();

  const currentSearch = new URLSearchParams(search).get('search') || '';
  const [value, setValue] = useState(currentSearch);
  const [showHelp, setShowHelp] = useState(false);

  useEffect(() => {
    setValue(currentSearch);
  }, [currentSearch]);

  const submitSearch = useCallback(
    (searchValue: string) => {
      const params = new URLSearchParams(search);
      const trimmed = searchValue.trim();
      if (trimmed) {
        params.set('search', trimmed);
      } else {
        params.delete('search');
      }
      // A new query invalidates the current offset.
      params.delete('page');
      history.push({ pathname, search: params.toString() });
    },
    [search, pathname, history]
  );

  const handleClear = () => {
    setValue('');
    submitSearch('');
  };

  const handleKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'Enter') {
      submitSearch(value);
    }
    if (event.key === 'Escape') {
      if (value) {
        handleClear();
      } else {
        setShowHelp(false);
      }
    }
  };

  return (
    <div className={s.wrapper}>
      <div className={s.searchBar} data-active={!!currentSearch || undefined}>
        <input
          type="text"
          className={s.input}
          value={value}
          onChange={({ currentTarget }) => setValue(currentTarget.value)}
          onKeyDown={handleKeyDown}
          onFocus={() => setShowHelp(true)}
          onBlur={() => setTimeout(() => setShowHelp(false), 200)}
          placeholder={t('QUEUE.SEARCH.PLACEHOLDER')}
          aria-label={t('QUEUE.SEARCH.PLACEHOLDER')}
        />
        {!!value && (
          <Button
            theme="basic"
            compact
            className={s.clearButton}
            onClick={handleClear}
            title={t('QUEUE.SEARCH.CLEAR')}
            aria-label={t('QUEUE.SEARCH.CLEAR')}
          >
            <CloseIcon />
          </Button>
        )}
        <Button
          theme="primary"
          compact
          className={s.searchButton}
          onClick={() => submitSearch(value)}
          title={t('QUEUE.SEARCH.BUTTON')}
          aria-label={t('QUEUE.SEARCH.BUTTON')}
        >
          <SearchIcon />
        </Button>
      </div>
      {showHelp && !currentSearch && (
        <div className={s.helpDropdown}>
          <div className={s.helpTitle}>{t('QUEUE.SEARCH.HELP_TITLE')}</div>
          {HELP_ROWS.map(({ code, key }) => (
            <div key={code} className={s.helpSection}>
              <code>{code}</code>
              <span>{t(key)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
