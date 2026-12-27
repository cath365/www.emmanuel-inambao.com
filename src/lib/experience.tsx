'use client'

import { persistPortfolioData } from '@/lib/portfolio-persistence'
import { createContext, useContext, useState, useEffect, ReactNode } from 'react'

import { defaultExperiences, mergeExperienceData, type Experience } from '@/lib/experience-data'

export type { Experience } from '@/lib/experience-data'

interface ExperienceContextType {
  experiences: Experience[]
  addExperience: (experience: Experience) => void
  updateExperience: (id: string, experience: Partial<Experience>) => void
  deleteExperience: (id: string) => void
}

const ExperienceContext = createContext<ExperienceContextType | undefined>(undefined)


function saveToServer(data: Experience[]) {
  void persistPortfolioData('experiences', data).catch(error => console.error('Failed to save experiences:', error))
}

// initialData comes from the server render (undefined when the server could not read storage).
export function ExperienceProvider({ children, initialData }: { children: ReactNode; initialData?: unknown }) {
  const [experiences, setExperiences] = useState<Experience[]>(() => mergeExperienceData(initialData))
  const [isLoaded, setIsLoaded] = useState(false)

  useEffect(() => {
    fetch('/api/portfolio-data?key=experiences', { cache: 'no-store' })
      .then(r => r.json())
      .then(data => {
        setExperiences(mergeExperienceData(data))
      })
      .catch(() => {
        setExperiences(defaultExperiences)
      })
      .finally(() => setIsLoaded(true))
  }, [])

  useEffect(() => {
    if (isLoaded) {
      localStorage.setItem('portfolio-experiences', JSON.stringify(experiences))
    }
  }, [experiences, isLoaded])

  const addExperience = (experience: Experience) => {
    setExperiences(prev => {
      const updated = [experience, ...prev]
      saveToServer(updated)
      return updated
    })
  }

  const updateExperience = (id: string, updates: Partial<Experience>) => {
    setExperiences(prev => {
      const updated = prev.map(exp => exp.id === id ? { ...exp, ...updates } : exp)
      saveToServer(updated)
      return updated
    })
  }

  const deleteExperience = (id: string) => {
    setExperiences(prev => {
      const updated = prev.filter(exp => exp.id !== id)
      saveToServer(updated)
      return updated
    })
  }

  return (
    <ExperienceContext.Provider value={{ experiences, addExperience, updateExperience, deleteExperience }}>
      {children}
    </ExperienceContext.Provider>
  )
}

export function useExperience() {
  const context = useContext(ExperienceContext)
  if (!context) {
    throw new Error('useExperience must be used within ExperienceProvider')
  }
  return context
}
