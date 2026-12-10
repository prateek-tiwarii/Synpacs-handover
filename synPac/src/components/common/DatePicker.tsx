import * as React from 'react'
import { Calendar as CalendarIcon } from 'lucide-react'
import { format, parse, isValid } from 'date-fns'

import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Calendar } from '@/components/ui/calendar'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'

interface DatePickerProps {
  value?: string
  onChange: (value: string) => void
  placeholder?: string
  className?: string
  buttonClassName?: string
  disabled?: boolean
  fromYear?: number
  toYear?: number
  displayFormat?: string
  align?: 'start' | 'center' | 'end'
}

const ISO = 'yyyy-MM-dd'

const toDate = (value?: string): Date | undefined => {
  if (!value) return undefined
  const parsed = parse(value, ISO, new Date())
  return isValid(parsed) ? parsed : undefined
}

export function DatePicker({
  value,
  onChange,
  placeholder = 'Pick a date',
  className,
  buttonClassName,
  disabled,
  fromYear = 1940,
  toYear = new Date().getFullYear() + 2,
  displayFormat = 'dd/MM/yyyy',
  align = 'start',
}: DatePickerProps) {
  const [open, setOpen] = React.useState(false)
  const selected = toDate(value)

  return (
    <div className={cn('relative', className)}>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            disabled={disabled}
            className={cn(
              'w-full justify-start gap-2 font-normal bg-white border-slate-200 text-slate-800',
              !selected && 'text-slate-400',
              buttonClassName,
            )}
          >
            <CalendarIcon className="h-3.5 w-3.5 text-slate-500 shrink-0" />
            <span className="truncate">
              {selected ? format(selected, displayFormat) : placeholder}
            </span>
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-auto p-0" align={align}>
          <Calendar
            mode="single"
            captionLayout="dropdown"
            selected={selected}
            defaultMonth={selected ?? new Date()}
            startMonth={new Date(fromYear, 0)}
            endMonth={new Date(toYear, 11)}
            onSelect={(date) => {
              if (!date) {
                onChange('')
              } else {
                onChange(format(date, ISO))
              }
              setOpen(false)
            }}
          />
        </PopoverContent>
      </Popover>
    </div>
  )
}
