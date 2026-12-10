import { useMemo, useRef, useState } from 'react';
import { Search, Plus, Upload, Trash2, FileText, Stethoscope, Calendar, User } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Separator } from '@/components/ui/separator';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from '@/components/ui/select';
import {
  getAllReportTemplates,
  removeUserReportTemplate,
  saveUserReportTemplate,
  TEMPLATE_MODALITY_OPTIONS,
  type TemplateModality,
  type ReportTemplate,
} from '@/lib/reportTemplates';

const getModalityIcon = (modality: string) => {
  switch (modality) {
    case 'CT':
    case 'MR':
    case 'CR':
    case 'DX':
      return <Stethoscope className="h-4 w-4" />;
    case 'USG':
    case 'ECHO':
      return <FileText className="h-4 w-4" />;
    default:
      return <FileText className="h-4 w-4" />;
  }
};

const getModalityColor = (modality: string) => {
  switch (modality) {
    case 'CT':
      return 'bg-blue-50 text-blue-700 border-blue-200';
    case 'MR':
      return 'bg-purple-50 text-purple-700 border-purple-200';
    case 'USG':
      return 'bg-green-50 text-green-700 border-green-200';
    case 'ECHO':
      return 'bg-pink-50 text-pink-700 border-pink-200';
    case 'NM':
      return 'bg-yellow-50 text-yellow-700 border-yellow-200';
    case 'CR':
    case 'DX':
      return 'bg-gray-50 text-gray-700 border-gray-200';
    default:
      return 'bg-gray-50 text-gray-700 border-gray-200';
  }
};

export const Templates = () => {
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [templatesVersion, setTemplatesVersion] = useState(0);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string | null>(null);
  const [newTemplateName, setNewTemplateName] = useState('');
  const [newTemplateContent, setNewTemplateContent] = useState('');
  const [newTemplateModality, setNewTemplateModality] = useState<TemplateModality>('CT');
  const uploadInputRef = useRef<HTMLInputElement>(null);

  const templates = useMemo(() => getAllReportTemplates(), [templatesVersion]);

  const selectedTemplate =
    templates.find((template) => template.id === selectedTemplateId) || templates[0] || null;

  const filteredTemplates = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return templates;
    return templates.filter(
      (template) =>
        template.name.toLowerCase().includes(query) ||
        template.modality.toLowerCase().includes(query)
    );
  }, [searchQuery, templates]);

  const systemTemplates = filteredTemplates.filter((t) => t.source === 'system');
  const userTemplates = filteredTemplates.filter((t) => t.source === 'user');

  const handleSaveTemplate = () => {
    if (!newTemplateName.trim() || !newTemplateContent.trim()) return;

    const saved = saveUserReportTemplate({
      name: newTemplateName,
      content: newTemplateContent,
      modality: newTemplateModality,
    });

    setSelectedTemplateId(saved.id);
    setNewTemplateName('');
    setNewTemplateContent('');
    setNewTemplateModality('CT');
    setIsAddModalOpen(false);
    setTemplatesVersion((prev) => prev + 1);
  };

  const handleDeleteTemplate = (templateId: string) => {
    removeUserReportTemplate(templateId);
    setTemplatesVersion((prev) => prev + 1);
    if (selectedTemplateId === templateId) {
      setSelectedTemplateId(null);
    }
  };

  const handleUploadTemplate = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (e) => {
      const text = typeof e.target?.result === 'string' ? e.target.result : '';
      if (!text.trim()) return;
      const templateName = file.name.replace(/\.[^/.]+$/, '');
      const saved = saveUserReportTemplate({
        name: templateName || `Uploaded Template ${Date.now()}`,
        content: text,
        modality: newTemplateModality,
      });
      setSelectedTemplateId(saved.id);
      setTemplatesVersion((prev) => prev + 1);
    };
    reader.readAsText(file);
    event.target.value = '';
  };

  const TemplateListItem = ({ template }: { template: ReportTemplate }) => (
    <button
      onClick={() => setSelectedTemplateId(template.id)}
      className={`w-full text-left p-4 rounded-xl transition-all duration-200 border ${
        selectedTemplate?.id === template.id
          ? 'bg-primary/5 border-primary/30 shadow-sm'
          : 'bg-white border-transparent hover:bg-gray-50 hover:border-gray-200'
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1.5">
            <h3 className="font-semibold text-gray-900 truncate">{template.name}</h3>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant="outline" className={`text-xs font-medium ${getModalityColor(template.modality)}`}>
              {template.modality}
            </Badge>
            <span className="text-xs text-gray-400">
              {template.source === 'system' ? 'System' : 'Custom'}
            </span>
          </div>
        </div>
        {template.source === 'user' && (
          <Button
            variant="ghost"
            size="sm"
            className="h-8 w-8 p-0 text-gray-400 hover:text-red-500 hover:bg-red-50 opacity-0 group-hover:opacity-100 transition-opacity"
            onClick={(e) => {
              e.stopPropagation();
              handleDeleteTemplate(template.id);
            }}
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        )}
      </div>
    </button>
  );

  return (
    <div className="flex h-[700px]">
      <input
        ref={uploadInputRef}
        type="file"
        accept=".txt,.rtf,.doc,.docx"
        className="hidden"
        onChange={handleUploadTemplate}
      />

      {/* Left Sidebar - Template List */}
      <div className="w-[400px] border-r border-gray-200 flex flex-col bg-gray-50/50">
        {/* Search and Actions Header */}
        <div className="p-5 border-b border-gray-200 bg-white">
          <div className="relative mb-4">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
            <Input
              placeholder="Search templates..."
              className="pl-10 bg-gray-50 border-gray-200 focus:bg-white transition-colors"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
          <div className="flex gap-2">
            <Button
              onClick={() => setIsAddModalOpen(true)}
              className="flex-1 bg-primary hover:bg-primary/90 text-white gap-2"
            >
              <Plus className="h-4 w-4" />
              New Template
            </Button>
            <Button
              variant="outline"
              className="gap-2 text-gray-600 border-gray-200 hover:bg-gray-50"
              onClick={() => uploadInputRef.current?.click()}
            >
              <Upload className="h-4 w-4" />
              Import
            </Button>
          </div>
        </div>

        {/* Templates List */}
        <ScrollArea className="flex-1 p-4">
          <div className="space-y-4">
            {userTemplates.length > 0 && (
              <div>
                <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-3 px-2">
                  Custom Templates ({userTemplates.length})
                </h3>
                <div className="space-y-2 group">
                  {userTemplates.map((template) => (
                    <TemplateListItem key={template.id} template={template} />
                  ))}
                </div>
              </div>
            )}

            {systemTemplates.length > 0 && (
              <div>
                {userTemplates.length > 0 && <Separator className="my-4" />}
                <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-3 px-2">
                  System Templates ({systemTemplates.length})
                </h3>
                <div className="space-y-2">
                  {systemTemplates.map((template) => (
                    <TemplateListItem key={template.id} template={template} />
                  ))}
                </div>
              </div>
            )}

            {filteredTemplates.length === 0 && (
              <div className="text-center py-12 px-4">
                <div className="w-12 h-12 bg-gray-100 rounded-full flex items-center justify-center mx-auto mb-3">
                  <Search className="h-5 w-5 text-gray-400" />
                </div>
                <p className="text-gray-500 font-medium">No templates found</p>
                <p className="text-sm text-gray-400 mt-1">Try adjusting your search</p>
              </div>
            )}
          </div>
        </ScrollArea>

        {/* Footer Stats */}
        <div className="p-4 border-t border-gray-200 bg-white">
          <div className="flex justify-between text-sm text-gray-500">
            <span>{templates.length} total templates</span>
            <span>{userTemplates.length} custom</span>
          </div>
        </div>
      </div>

      {/* Right Side - Preview */}
      <div className="flex-1 flex flex-col bg-white">
        {selectedTemplate ? (
          <>
            {/* Preview Header */}
            <div className="px-8 py-6 border-b border-gray-200">
              <div className="flex items-start justify-between">
                <div>
                  <div className="flex items-center gap-3 mb-2">
                    <Badge variant="outline" className={`${getModalityColor(selectedTemplate.modality)}`}>
                      <span className="flex items-center gap-1.5">
                        {getModalityIcon(selectedTemplate.modality)}
                        {selectedTemplate.modality}
                      </span>
                    </Badge>
                    {selectedTemplate.source === 'system' ? (
                      <Badge variant="secondary" className="text-xs">System</Badge>
                    ) : (
                      <Badge variant="secondary" className="text-xs bg-green-50 text-green-700 hover:bg-green-50">Custom</Badge>
                    )}
                  </div>
                  <h2 className="text-xl font-bold text-gray-900">{selectedTemplate.name}</h2>
                </div>
                {selectedTemplate.source === 'user' && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="text-red-600 border-red-200 hover:bg-red-50 hover:text-red-700"
                    onClick={() => handleDeleteTemplate(selectedTemplate.id)}
                  >
                    <Trash2 className="h-4 w-4 mr-2" />
                    Delete
                  </Button>
                )}
              </div>
            </div>

            {/* Preview Content */}
            <ScrollArea className="flex-1 p-8">
              <div className="max-w-3xl">
                <div className="bg-gray-50 rounded-xl p-6 border border-gray-200">
                  <div className="flex items-center gap-2 mb-4 text-gray-400 text-sm">
                    <FileText className="h-4 w-4" />
                    <span>Template Content</span>
                  </div>
                  <div className="prose prose-gray max-w-none">
                    <pre className="whitespace-pre-wrap font-mono text-sm text-gray-700 leading-relaxed bg-transparent p-0">
                      {selectedTemplate.content}
                    </pre>
                  </div>
                </div>

                {/* Template Meta Info */}
                <div className="mt-6 grid grid-cols-2 gap-4">
                  <div className="flex items-center gap-3 p-4 bg-gray-50 rounded-lg">
                    <Calendar className="h-5 w-5 text-gray-400" />
                    <div>
                      <p className="text-xs text-gray-500">Created</p>
                      <p className="text-sm font-medium text-gray-900">
                        {selectedTemplate.created_at
                        ? new Date(selectedTemplate.created_at).toLocaleDateString('en-US', {
                            year: 'numeric',
                            month: 'short',
                            day: 'numeric',
                          })
                        : 'N/A'}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 p-4 bg-gray-50 rounded-lg">
                    <User className="h-5 w-5 text-gray-400" />
                    <div>
                      <p className="text-xs text-gray-500">Author</p>
                      <p className="text-sm font-medium text-gray-900">
                        {selectedTemplate.source === 'system' ? 'System' : 'You'}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </ScrollArea>
          </>
        ) : (
          <div className="flex-1 flex items-center justify-center">
            <div className="text-center">
              <div className="w-16 h-16 bg-gray-100 rounded-2xl flex items-center justify-center mx-auto mb-4">
                <FileText className="h-8 w-8 text-gray-300" />
              </div>
              <h3 className="text-lg font-semibold text-gray-900 mb-1">No template selected</h3>
              <p className="text-gray-500">Select a template from the list to view its contents</p>
            </div>
          </div>
        )}
      </div>

      {/* Add Template Modal */}
      <Dialog open={isAddModalOpen} onOpenChange={setIsAddModalOpen}>
        <DialogContent className="sm:max-w-[700px] bg-white p-0 gap-0 overflow-hidden">
          <DialogHeader className="p-6 pb-4 border-b border-gray-100">
            <DialogTitle className="text-xl font-bold text-gray-900">Create New Template</DialogTitle>
          </DialogHeader>
          <div className="p-6 space-y-6">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="text-sm font-semibold text-gray-900">Template Name</label>
                <Input
                  placeholder="e.g., Normal CT Brain"
                  className="border-gray-200 focus:border-primary"
                  value={newTemplateName}
                  onChange={(e) => setNewTemplateName(e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-semibold text-gray-900">Modality</label>
                <Select
                  value={newTemplateModality}
                  onValueChange={(value) => setNewTemplateModality(value as TemplateModality)}
                >
                  <SelectTrigger className="border-gray-200">
                    <SelectValue placeholder="Select modality" />
                  </SelectTrigger>
                  <SelectContent>
                    {TEMPLATE_MODALITY_OPTIONS.map((modality) => (
                      <SelectItem key={modality} value={modality}>
                        {modality}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-2">
              <label className="text-sm font-semibold text-gray-900">Template Content</label>
              <Textarea
                placeholder="Enter the report template content here..."
                className="min-h-[280px] border-gray-200 resize-none focus:border-primary font-mono text-sm leading-relaxed"
                value={newTemplateContent}
                onChange={(e) => setNewTemplateContent(e.target.value)}
              />
              <p className="text-xs text-gray-400">
                This content will be inserted into reports when this template is selected.
              </p>
            </div>
          </div>
          <DialogFooter className="p-6 pt-4 border-t border-gray-100 bg-gray-50/50">
            <Button variant="outline" onClick={() => setIsAddModalOpen(false)} className="border-gray-200">
              Cancel
            </Button>
            <Button
              className="bg-primary hover:bg-primary/90 text-white px-6"
              onClick={handleSaveTemplate}
              disabled={!newTemplateName.trim() || !newTemplateContent.trim()}
            >
              <Plus className="h-4 w-4 mr-2" />
              Create Template
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};
