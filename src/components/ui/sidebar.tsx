'use client'

import Link from "next/link"
import Image from "next/image"
import { usePathname, useSearchParams } from "next/navigation"
import { useEffect, useState } from "react"
import { ChevronDown, LogOut } from "lucide-react"
import { Button } from "./button"

export type SidebarItem = {
  label: string
  mobileLabel?: string
  href: string
  icon?: React.ReactNode
}

export type SidebarSection = {
  title?: string
  items: SidebarItem[]
}

type SidebarProps = {
  sections?: SidebarSection[]
  items?: SidebarItem[]
  type: "sidebar" | "footer"
  user: {
    name: string
    role: string
  },
  onLogout: () => void
  logoSrc?: string
  onItemClick?: () => void
  variant?: "default" | "admin"
  collapsibleSections?: boolean
}

export function Sidebar({ items, sections, type, user, onLogout, logoSrc, onItemClick, variant = "default", collapsibleSections = false }: SidebarProps) {
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const currentQuery = searchParams?.toString() ?? ""
  const [expandedSections, setExpandedSections] = useState<Record<number, boolean>>(() =>
    Object.fromEntries(
      (sections ?? []).map((section, index) => [
        index,
        section.items.some((item) => pathname === item.href || pathname?.startsWith(item.href.split("?")[0] + "/")),
      ]),
    ),
  )
  const activeSectionIndex = sections?.findIndex((section) =>
    section.items.some((item) => pathname === item.href.split("?")[0] || pathname?.startsWith(item.href.split("?")[0] + "/")),
  ) ?? -1

  useEffect(() => {
    if (!collapsibleSections) return
    if (activeSectionIndex >= 0) {
      setExpandedSections((current) => current[activeSectionIndex]
        ? current
        : { ...current, [activeSectionIndex]: true })
    }
  }, [activeSectionIndex, collapsibleSections])

  const handleLogout = async () => {
    onLogout()
  }

  const getInitials = (name: string) => {
    return name
      .split(' ')
      .map(n => n[0])
      .join('')
      .toUpperCase()
      .slice(0, 2)
  }

  const getRoleName = (role: string) => {
    const roles: Record<string, string> = {
      'admin': 'Administrador',
      'supervisor': 'Supervisor',
      'vendedor': 'Vendedor'
    }
    return roles[role] || role
  }

  // Renderizar item individual
  const renderItem = (item: SidebarItem, index: number) => {
    const [itemPath, itemQuery] = item.href.split("?")
    const isActive = pathname === itemPath
      ? (!itemQuery || itemQuery === currentQuery)
      : pathname?.startsWith(itemPath + '/')

    return (
      <li key={`${item.href}-${index}`}>
        <Link
          href={item.href}
          onClick={onItemClick}
          className={`
                        group relative flex items-center gap-3 rounded-lg px-3.5 py-2.5
                        transition-colors duration-150 outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring focus-visible:ring-offset-2 focus-visible:ring-offset-sidebar
                        ${isActive
              ? 'bg-sidebar-accent text-sidebar-accent-foreground before:absolute before:inset-y-2 before:left-0 before:w-0.5 before:rounded-full before:bg-energy'
              : 'text-muted-foreground hover:bg-sidebar-accent/70 hover:text-sidebar-foreground active:bg-sidebar-accent'
            }
                    `}
        >
          <div className={`
                        flex size-4 shrink-0 items-center justify-center text-current
                        [&_svg]:size-4 [&_svg]:shrink-0
                    `}>
            {item.icon}
          </div>
          <span className="text-sm font-medium">
            {item.label}
          </span>
        </Link>
      </li>
    )
  }

  return (
    <div className="w-full h-full">
      {
        type === "sidebar" ? (
          <div className={`flex flex-col h-full bg-background border-r border-border ${variant === "admin" ? "shadow-sm" : ""}`}>
            {/* Logo Section */}
            <div className="p-3 border-b border-border">
              <Link href="/" className={`flex items-center justify-center ${variant === "admin" ? "flex-col py-2" : ""}`}>
                <Image
                  src={logoSrc || "/logo.svg"}
                  alt="Solo Energia"
                  width={180}
                  height={180}
                  className={`object-contain ${variant === "admin" ? "h-12 w-36" : ""}`}
                  priority
                  unoptimized
                  onError={(e) => {
                    const target = e.target as HTMLImageElement
                    target.style.display = 'none'
                    const parent = target.parentElement
                    if (parent && !parent.querySelector('.logo-fallback')) {
                      const fallback = document.createElement('div')
                      fallback.className = 'logo-fallback text-center'
                      fallback.innerHTML = `
                                                    <div class="text-2xl font-bold text-primary">
                                                        SOLO
                                                    </div>
                                                `
                      parent.appendChild(fallback)
                    }
                  }}
                />
                {variant === "admin" && (
                  <span className="mt-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                    Administração
                  </span>
                )}
              </Link>
            </div>

            {/* Navigation */}
            <nav className="flex-1 px-3 py-4 overflow-y-auto">
              {sections ? (
                <div className={variant === "admin" ? "space-y-5" : "space-y-6"}>
                  {sections.map((section, sectionIndex) => (
                    <div key={sectionIndex}>
                      {section.title && (
                        collapsibleSections ? (
                          <button
                            type="button"
                            aria-expanded={!!expandedSections[sectionIndex]}
                            aria-controls={`sidebar-section-${sectionIndex}`}
                            onClick={() => setExpandedSections((current) => ({
                              ...current,
                              [sectionIndex]: !current[sectionIndex],
                            }))}
                            className="mb-2 flex w-full items-center justify-between rounded-md px-3 py-2 text-left outline-none transition-colors hover:bg-sidebar-accent/70 focus-visible:ring-2 focus-visible:ring-sidebar-ring"
                          >
                            <h3 className="text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                              {section.title}
                            </h3>
                            <ChevronDown className={`size-3.5 text-muted-foreground transition-transform ${expandedSections[sectionIndex] ? "rotate-180" : ""}`} aria-hidden="true" />
                          </button>
                        ) : (
                          <h3 className={`px-4 mb-2 text-[10px] font-semibold uppercase tracking-[0.16em] ${variant === "admin" ? "text-muted-foreground" : "text-foreground tracking-wider"}`}>
                            {section.title}
                          </h3>
                        )
                      )}
                      <ul
                        id={collapsibleSections ? `sidebar-section-${sectionIndex}` : undefined}
                        hidden={collapsibleSections && !expandedSections[sectionIndex]}
                        className={variant === "admin" ? "flex flex-col gap-1" : "flex flex-col gap-2"}
                      >
                        {section.items.map((item, itemIndex) => renderItem(item, itemIndex))}
                      </ul>
                    </div>
                  ))}
                </div>
              ) : (
                <ul className="flex flex-col gap-1">
                  {items?.map((item, index) => renderItem(item, index))}
                </ul>
              )}
            </nav>

            {/* User Footer */}
            <div className="p-4 border-t border-border bg-background">
              {user && (
                <div className="space-y-3">
                  {/* User Info */}
                  <div className="flex items-center gap-3">
                    {/* Avatar */}
                    <div className="w-10 h-10 rounded-full bg-background text-foreground flex items-center justify-center font-semibold text-sm">
                      {getInitials(user.name || 'User')}
                    </div>

                    {/* User Details */}
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-foreground truncate">
                        {user.name}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {/* {getRoleName(user.role)} */}
                      </p>
                    </div>
                  </div>

                  {/* Logout Button */}
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={handleLogout}
                    className="w-full justify-start gap-2"
                  >
                    <LogOut className="w-4 h-4" />
                    Sair
                  </Button>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="fixed bottom-0 left-0 right-0 z-50 bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60 border-t border-border py-2">
            <ul className={`flex flex-row items-center px-2 ${variant === "admin" ? "w-max min-w-full justify-start gap-1 overflow-x-auto" : "w-full justify-around max-w-2xl mx-auto"}`}>
              {/* Flatten sections into items for footer mode */}
              {(items || sections?.flatMap(s => s.items) || []).map((item, index) => {
                const [itemPath, itemQuery] = item.href.split("?")
                const isActive = pathname === itemPath
                  ? (!itemQuery || itemQuery === currentQuery)
                  : pathname?.startsWith(itemPath + '/')

                return (
                  <li key={`${item.href}-${index}`} className={`relative ${variant === "admin" ? "w-[76px] shrink-0" : "flex-1"}`}>
                    <Link
                      href={item.href}
                      onClick={onItemClick}
                      className={`
                        flex flex-col items-center justify-center gap-1 rounded-lg px-2 py-2
                        transition-colors duration-150 outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background
                        ${isActive
                          ? 'text-primary'
                          : 'text-muted-foreground hover:text-foreground'
                        }
                      `}
                    >
                      <div className={`
                        flex size-4 items-center justify-center [&_svg]:size-4 [&_svg]:shrink-0
                      `}>
                        {item.icon}
                      </div>
                      <p className={`
                        text-[10px] font-medium text-center leading-tight
                        ${isActive ? 'text-primary' : 'text-muted-foreground'}
                      `}>
                        {item.mobileLabel ?? item.label}
                      </p>
                    </Link>
                    {isActive && (
                      <div className="absolute bottom-0 left-1/2 -translate-x-1/2 w-10 h-1 bg-primary rounded-t-full" />
                    )}
                  </li>
                )
              })}
              <li className={`relative ${variant === "admin" ? "w-[76px] shrink-0" : "flex-1"}`}>
                <button
                  type="button"
                  onClick={handleLogout}
                  aria-label="Sair"
                  className="flex w-full flex-col items-center justify-center gap-1 rounded-lg px-2 py-2 text-muted-foreground transition-colors duration-150 outline-none hover:text-destructive focus-visible:ring-2 focus-visible:ring-sidebar-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                >
                  <div className="flex size-4 items-center justify-center">
                    <LogOut className="size-4 shrink-0" />
                  </div>
                  <p className="text-[10px] font-medium text-center leading-tight">Sair</p>
                </button>
              </li>
            </ul>
          </div>
        )
      }
    </div>
  )
}