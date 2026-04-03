import React, { useCallback, useEffect, useState } from 'react';
import { useHistory, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { SearchIcon } from '../Icons/Search';
import s from './SearchBar.module.css';

export const SearchBar = () => {
  const { t } = useTranslation();
  const { search, pathname } = useLocation();
  const history = useHistory();
  const [value, setValue] = useState(() => new URLSearchParams(search).get('search') || '');
  const [showHelp, setShowHelp] = useState(false);

  const currentSearch = new URLSearchParams(search).get('search') || '';
  const isActive = !!currentSearch;

  useEffect(() => {
    setValue(currentSearch);
  }, [currentSearch]);

  const submitSearch = useCallback(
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

  const handleClear = () => {
    setValue('');
    submitSearch('');
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      submitSearch(value);
    }
    if (e.key === 'Escape') {
      if (value) {
        handleClear();
      } else {
        setShowHelp(false);
      }
    }
  };

  return (
    <div className={s.wrapper}>
      <div className={`${s.searchBar} ${isActive ? s.active : ''}`}>
        <input
          type="text"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={handleKeyDown}
          onFocus={() => setShowHelp(true)}
          onBlur={() => setTimeout(() => setShowHelp(false), 200)}
          placeholder={t('QUEUE.SEARCH.PLACEHOLDER')}
          className={s.input}
        />
        {value && (
          <button className={s.clearBtn} onClick={handleClear} type="button" aria-label={t('QUEUE.SEARCH.CLEAR')}>
            &times;
          </button>
        )}
        <button
          className={s.searchBtn}
          onClick={() => submitSearch(value)}
          type="button"
          aria-label={t('QUEUE.SEARCH.BUTTON')}
        >
          <SearchIcon />
        </button>
      </div>
      {showHelp && !isActive && (
        <div className={s.helpDropdown}>
          <div className={s.helpTitle}>{t('QUEUE.SEARCH.HELP_TITLE')}</div>
          <div className={s.helpSection}>
            <code>timeout</code> <span>{t('QUEUE.SEARCH.HELP_TEXT')}</span>
          </div>
          <div className={s.helpSection}>
            <code>id:123</code> <span>{t('QUEUE.SEARCH.HELP_ID')}</span>
          </div>
          <div className={s.helpSection}>
            <code>jobData.userId:&quot;abc&quot;</code> <span>{t('QUEUE.SEARCH.HELP_DATA')}</span>
          </div>
          <div className={s.helpSection}>
            <code>error:&quot;timeout&quot;</code> <span>{t('QUEUE.SEARCH.HELP_ERROR')}</span>
          </div>
          <div className={s.helpSection}>
            <code>returnValue:&quot;ok&quot;</code> <span>{t('QUEUE.SEARCH.HELP_RETURN')}</span>
          </div>
          <div className={s.helpSection}>
            <code>name:email AND error:*</code> <span>{t('QUEUE.SEARCH.HELP_COMBINE')}</span>
          </div>
        </div>
      )}
    </div>
  );
};
